using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace JsoRecepcion
{
    public class MainForm : Form
    {
        private readonly WebView2 webView;
        private readonly SupabaseSyncService syncService;
        private readonly FingerprintService fingerprint;
        private readonly AppConfig config;
        private readonly ITurnstileAdapter turnstileAdapter;
        private readonly System.Windows.Forms.Timer cloudSyncTimer;
        private readonly System.Windows.Forms.Timer realtimeSyncDebounceTimer;
        private readonly System.Windows.Forms.Timer offlineFlushTimer;
        private readonly System.Windows.Forms.Timer hardwareStatusTimer;
        private readonly SemaphoreSlim cloudSyncSemaphore = new SemaphoreSlim(1, 1);
        private CoreWebView2Environment sharedWebViewEnv;
        private SecondMonitorForm secondMonitorForm;
        private bool webReady;
        private bool hidBarcodeActivityDetected;
        private bool turnstilePortBusy;
        private string turnstileBusyMessage = "";
        private volatile bool turnstileRecovering;
        private int _turnstileProbeRunningFlag;
        private const int MaxTurnstileQueueDepth = 4;

        private sealed class TurnstilePulseRequest
        {
            public string Port { get; set; } = "";
            public int Baud { get; set; }
            public int PulseMs { get; set; }
            public string Command { get; set; } = "OPEN";
            public string RequestId { get; set; } = "";
        }

        private readonly ConcurrentQueue<TurnstilePulseRequest> _turnstileQueue =
            new ConcurrentQueue<TurnstilePulseRequest>();
        private readonly SemaphoreSlim _turnstileWorkerSemaphore = new SemaphoreSlim(1, 1);

        public MainForm()
        {
            Text = "J$O GymFlow OS — Recepción";
            WindowState = FormWindowState.Maximized;
            MinimumSize = new Size(1024, 680);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(10, 10, 10);
            KeyPreview = true;

            TryLoadAppIcon();

            syncService = new SupabaseSyncService();
            config = syncService.GetConfig();
            turnstileAdapter = string.Equals(config.TurnstileMode, "ip_facial", StringComparison.OrdinalIgnoreCase)
                ? (ITurnstileAdapter)new IpFaceTurnstileAdapter(config)
                : new SerialTurnstileAdapter(config.comPort);
            fingerprint = new FingerprintService();

            webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(10, 10, 10)
            };
            Controls.Add(webView);

            // Recargar caché RAM de plantillas DPFPTemplate de Supabase cada 60 segundos en hilo separado
            cloudSyncTimer = new System.Windows.Forms.Timer
            {
                Interval = 60000
            };
            cloudSyncTimer.Tick += (_, _) => _ = Task.Run(() => RunBackgroundSyncAsync());

            // Debounce de 10 segundos para eventos Realtime de public.members (evita descargas masivas en cada check-in)
            realtimeSyncDebounceTimer = new System.Windows.Forms.Timer
            {
                Interval = 10000
            };
            realtimeSyncDebounceTimer.Tick += (_, _) =>
            {
                realtimeSyncDebounceTimer.Stop();
                _ = Task.Run(() => RunBackgroundSyncAsync());
            };

            // Reintentar subida en segundo plano de check-ins pendientes guardados offline
            offlineFlushTimer = new System.Windows.Forms.Timer
            {
                Interval = 15000
            };
            offlineFlushTimer.Tick += (_, _) => _ = Task.Run(() => syncService.FlushPendingOpsAsync());

            hardwareStatusTimer = new System.Windows.Forms.Timer
            {
                Interval = 3000
            };
            hardwareStatusTimer.Tick += (_, _) =>
            {
                fingerprint.RefreshReaderPresence();
                if (turnstilePortBusy && _turnstileQueue.IsEmpty && _turnstileWorkerSemaphore.CurrentCount > 0)
                {
                    TryClearTurnstileBusyInBackground();
                }
                PostHardwareStatus();
            };

            WireEvents();
            Load += async (_, _) => await InitializeDesktopAsync();
        }

        private void TryLoadAppIcon()
        {
            try
            {
                string icoPath = Path.Combine(AppContext.BaseDirectory, "app.ico");
                if (File.Exists(icoPath))
                {
                    Icon = new Icon(icoPath);
                }
                else
                {
                    Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                }
            }
            catch { }
        }

        private void WireEvents()
        {
            KeyDown += (_, e) =>
            {
                if (e.KeyCode == Keys.F5 || (e.Control && e.KeyCode == Keys.R))
                {
                    e.Handled = true;
                    e.SuppressKeyPress = true;
                    ReloadWebApp();
                }
            };

            FormClosing += (_, _) =>
            {
                try { cloudSyncTimer.Stop(); cloudSyncTimer.Dispose(); } catch { }
                try { realtimeSyncDebounceTimer.Stop(); realtimeSyncDebounceTimer.Dispose(); } catch { }
                try { offlineFlushTimer.Stop(); } catch { }
                try { hardwareStatusTimer.Stop(); } catch { }
                try
                {
                    if (secondMonitorForm != null && !secondMonitorForm.IsDisposed)
                    {
                        secondMonitorForm.Close();
                        secondMonitorForm.Dispose();
                        secondMonitorForm = null;
                    }
                }
                catch { }
                try { syncService.Dispose(); } catch { }
                try { fingerprint.Dispose(); } catch { }
                try { webView.Dispose(); } catch { }
            };

            syncService.MembersRealtimeChanged += (_, _) =>
            {
                ScheduleDebouncedRealtimeSync();
            };

            fingerprint.FingerprintVerified += (_, e) =>
            {
                HandleNativeFingerprintMatchImmediate(e);
            };

            fingerprint.EnrollmentStep += async (_, e) =>
            {
                await HandleNativeEnrollmentStepAsync(e);
            };

            fingerprint.ReaderStatusChanged += (_, _) =>
            {
                PostHardwareStatus();
            };

            fingerprint.HardwareError += (_, msg) =>
            {
                PostMessageToWeb(new
                {
                    type = "HARDWARE_ERROR",
                    source = "fingerprint",
                    message = msg
                });
            };
        }

        private async Task InitializeDesktopAsync()
        {
            // 1) Carga síncrona inmediata desde disco (huellas/*.fpt y data/members_cache.json) en RAM antes de capturar
            fingerprint.LoadAllBinaryTemplatesFromDisk();
            fingerprint.SetMembersPool(syncService.GetCachedMembersSnapshot());
            fingerprint.StartContinuousCapture();
            _ = Task.Run(() =>
            {
                SerialPulseResult probe = TurnstileSerialService.ProbePortAvailability(config.comPort);
                bool busy = !probe.Ok && FingerprintService.IsAcquisitionBusyMessage(probe.Message);
                turnstilePortBusy = busy;
                turnstileBusyMessage = busy ? probe.Message : "";
                PostHardwareStatus();
            });

            // 2) Iniciar sincronización de socios con Supabase en hilo separado (Task.Run) sin bloquear el arranque ni la captura
            syncService.StartRealtimeMembersSubscription();
            _ = Task.Run(() => RunBackgroundSyncAsync());
            cloudSyncTimer.Start();
            offlineFlushTimer.Start();

            // 3) Inicializar WebView2 con perfil persistente compartido en C:\JSO-Recepcion\webview-data
            try
            {
                string userDataDir = Program.WebViewDataRoot;
                Directory.CreateDirectory(userDataDir);

                sharedWebViewEnv = await CoreWebView2Environment.CreateAsync(null, userDataDir);
                await webView.EnsureCoreWebView2Async(sharedWebViewEnv);

                webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
                webView.CoreWebView2.Settings.AreDevToolsEnabled = true;
                webView.CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled = true;
                webView.CoreWebView2.Settings.IsStatusBarEnabled = false;

                webView.CoreWebView2.NewWindowRequested += (_, e) =>
                {
                    try
                    {
                        if (!string.IsNullOrWhiteSpace(e.Uri) &&
                            e.Uri.IndexOf("view=monitor", StringComparison.OrdinalIgnoreCase) >= 0)
                        {
                            e.Handled = true;
                            OpenOrFocusSecondMonitor(e.Uri);
                        }
                    }
                    catch { }
                };

                webView.CoreWebView2.WebMessageReceived += HandleWebMessageReceived;
                webView.CoreWebView2.NavigationCompleted += (_, _) =>
                {
                    webReady = true;
                    PostHardwareStatus();
                };

                string targetUrl = string.IsNullOrWhiteSpace(config.appUrl)
                    ? "https://gym-tau-puce.vercel.app/admin"
                    : config.appUrl.Trim();
                webView.Source = new Uri(targetUrl);
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "No se pudo inicializar Microsoft Edge WebView2.\nVerifica que WebView2 Runtime esté instalado.\n\nDetalle: " + ex.Message,
                    "J$O GymFlow OS — Recepción",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error
                );
            }

            // 4) Emitir HARDWARE_STATUS periódico cada 3s
            hardwareStatusTimer.Start();
        }

        private void ReloadWebApp()
        {
            try
            {
                webView.CoreWebView2?.Reload();
            }
            catch { }
        }

        private void ScheduleDebouncedRealtimeSync()
        {
            if (IsDisposed) return;
            void ResetTimer()
            {
                if (IsDisposed) return;
                try
                {
                    realtimeSyncDebounceTimer.Stop();
                    realtimeSyncDebounceTimer.Start();
                }
                catch { }
            }
            if (InvokeRequired)
            {
                try { BeginInvoke((Action)ResetTimer); } catch { }
            }
            else
            {
                ResetTimer();
            }
        }

        private async Task RunBackgroundSyncAsync()
        {
            if (!await cloudSyncSemaphore.WaitAsync(0))
            {
                return;
            }
            try
            {
                bool synced = await syncService.SyncFromSupabaseAsync();
                if (synced)
                {
                    fingerprint.SetMembersPool(syncService.GetCachedMembersSnapshot());
                    PostHardwareStatus();
                }
            }
            catch { }
            finally
            {
                cloudSyncSemaphore.Release();
            }
        }

        private void HandleWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            try
            {
                using JsonDocument doc = JsonDocument.Parse(args.WebMessageAsJson);
                JsonElement root = doc.RootElement;
                string msgType = root.TryGetProperty("type", out JsonElement tEl) ? (tEl.GetString() ?? "") : "";
                string reqId = root.TryGetProperty("requestId", out JsonElement idEl) ? (idEl.GetString() ?? "") : "";

                switch (msgType)
                {
                    case "GET_HARDWARE_STATUS":
                    case "DETECT_DEVICES":
                        fingerprint.RefreshReaderPresence();
                        PostHardwareStatus(reqId);
                        break;

                    case "OPEN_TURNSTILE":
                        {
                            string port = root.TryGetProperty("port", out JsonElement pEl) ? (pEl.GetString() ?? config.comPort) : config.comPort;
                            int baud = root.TryGetProperty("baudRate", out JsonElement bEl) && bEl.TryGetInt32(out int bv) ? bv : config.baudRate;
                            int pulse = root.TryGetProperty("pulseMs", out JsonElement psEl) && psEl.TryGetInt32(out int pv) ? pv : config.pulseMs;
                            string cmd = root.TryGetProperty("command", out JsonElement cEl) ? (cEl.GetString() ?? config.serialCommand) : config.serialCommand;
                            EnqueueTurnstileOpen(port, baud, pulse, cmd, reqId);
                        }
                        break;

                    case "START_ENROLLMENT":
                    case "CAPTURE_FINGERPRINT":
                        {
                            string memberId = root.TryGetProperty("memberId", out JsonElement mEl) ? (mEl.GetString() ?? "") : "";
                            fingerprint.BeginEnrollment(memberId);
                        }
                        break;

                    case "CANCEL_ENROLLMENT":
                        fingerprint.CancelEnrollment();
                        break;

                    case "MEMBERS_REALTIME_CHANGED":
                        ScheduleDebouncedRealtimeSync();
                        break;

                    case "SYNC_TEMPLATES":
                    case "RELOAD_TEMPLATES":
                        _ = Task.Run(async () =>
                        {
                            await RunBackgroundSyncAsync();
                            try
                            {
                                BeginInvoke(new Action(() => PostHardwareStatus(reqId)));
                            }
                            catch { }
                        });
                        break;

                    case "SYNC_MEMBER_TEMPLATE":
                        {
                            string memberId = root.TryGetProperty("memberId", out JsonElement mEl)
                                ? (mEl.GetString() ?? "")
                                : (root.TryGetProperty("id", out JsonElement iEl) ? (iEl.GetString() ?? "") : "");
                            string memberName = root.TryGetProperty("memberName", out JsonElement mnEl)
                                ? (mnEl.GetString() ?? "")
                                : (root.TryGetProperty("name", out JsonElement nEl) ? (nEl.GetString() ?? "") : "");
                            string status = root.TryGetProperty("status", out JsonElement stEl)
                                ? (stEl.GetString() ?? "")
                                : "";
                            string tplB64 = root.TryGetProperty("fingerprint_template", out JsonElement ftEl)
                                ? (ftEl.GetString() ?? "")
                                : (root.TryGetProperty("templateBase64", out JsonElement tbEl)
                                    ? (tbEl.GetString() ?? "")
                                    : (root.TryGetProperty("template", out JsonElement t2El) ? (t2El.GetString() ?? "") : ""));
                            string gymId = root.TryGetProperty("gymId", out JsonElement gEl) ? (gEl.GetString() ?? config.gymId) : config.gymId;
                            string slot = root.TryGetProperty("slot", out JsonElement slEl) ? (slEl.GetString() ?? "") : "";
                            string fpId = root.TryGetProperty("fingerprintId", out JsonElement fpiEl) ? (fpiEl.GetString() ?? "") : "";
                            bool isAlt = string.Equals(slot, "alt", StringComparison.OrdinalIgnoreCase);

                            if (!string.IsNullOrWhiteSpace(memberId) && !string.IsNullOrWhiteSpace(tplB64))
                            {
                                if (isAlt)
                                {
                                    fingerprint.SaveSecondaryBinaryTemplateBase64(memberId, string.IsNullOrWhiteSpace(fpId) ? "alt" : fpId, tplB64);
                                }
                                else
                                {
                                    fingerprint.SaveBinaryTemplateBase64(memberId, tplB64);
                                }
                                syncService.UpdateLocalFingerprint(memberId, tplB64, memberName, status, gymId, isAlt, fpId);
                                fingerprint.SetMembersPool(syncService.GetCachedMembersSnapshot());
                                PostHardwareStatus(reqId);
                            }
                        }
                        break;

                    case "DELETE_FINGERPRINT":
                    case "DELETE_MEMBER_FINGERPRINT":
                        {
                            string memberId = root.TryGetProperty("memberId", out JsonElement mEl)
                                ? (mEl.GetString() ?? "")
                                : (root.TryGetProperty("id", out JsonElement iEl) ? (iEl.GetString() ?? "") : "");
                            if (!string.IsNullOrWhiteSpace(memberId))
                            {
                                fingerprint.DeleteBinaryTemplate(memberId);
                                syncService.UpdateLocalFingerprint(memberId, "", "", "", "");
                                fingerprint.SetMembersPool(syncService.GetCachedMembersSnapshot());
                                PostHardwareStatus(reqId);
                            }
                        }
                        break;

                    case "ACTIVATE_CHECKIN_COOLDOWN":
                        break;

                    case "SYNC_MEMBERS_CACHE":
                        {
                            string gymId = root.TryGetProperty("gymId", out JsonElement gEl) ? (gEl.GetString() ?? config.gymId) : config.gymId;
                            if (root.TryGetProperty("members", out JsonElement arrEl) && arrEl.ValueKind == JsonValueKind.Array)
                            {
                                List<MemberCacheEntry> list = JsonSerializer.Deserialize<List<MemberCacheEntry>>(arrEl.GetRawText());
                                syncService.MergeWebMembersCache(gymId, list);
                                fingerprint.SetMembersPool(syncService.GetCachedMembersSnapshot());
                            }
                        }
                        break;

                    case "LOG_CHECKIN_CLOUD":
                        {
                            string memberId = root.TryGetProperty("memberId", out JsonElement mEl) ? (mEl.GetString() ?? "") : "";
                            string memberName = root.TryGetProperty("memberName", out JsonElement nEl) ? (nEl.GetString() ?? "Socio") : "Socio";
                            string gymId = root.TryGetProperty("gymId", out JsonElement gEl) ? (gEl.GetString() ?? config.gymId) : config.gymId;
                            string method = root.TryGetProperty("method", out JsonElement mtEl) ? (mtEl.GetString() ?? "fingerprint") : "fingerprint";
                            _ = syncService.UploadCheckinAsync(memberId, memberName, gymId, method);
                        }
                        break;

                    case "PRINT_TICKET":
                        {
                            string printer = root.TryGetProperty("printerName", out JsonElement prEl) ? (prEl.GetString() ?? config.defaultPrinter) : config.defaultPrinter;
                            string width = root.TryGetProperty("paperWidth", out JsonElement wEl) ? (wEl.GetString() ?? config.paperWidth) : config.paperWidth;
                            string title = root.TryGetProperty("title", out JsonElement tiEl) ? (tiEl.GetString() ?? "J$O GYM") : "J$O GYM";
                            List<string> lines = new List<string>();
                            if (root.TryGetProperty("lines", out JsonElement lEl) && lEl.ValueKind == JsonValueKind.Array)
                            {
                                foreach (JsonElement item in lEl.EnumerateArray())
                                {
                                    lines.Add(item.GetString() ?? "");
                                }
                            }
                            var (ok, message) = TicketPrinterService.PrintLines(printer, width, title, lines);
                            PostMessageToWeb(new { type = "PRINT_RESULT", requestId = reqId, ok, message });
                        }
                        break;

                    case "READ_FINGERPRINT":
                    case "START_CAPTURE":
                    case "START_READ":
                    case "RESTART_READER":
                        {
                            bool forceRestart = msgType == "RESTART_READER";
                            if (!forceRestart && fingerprint.IsCapturing)
                            {
                                PostMessageToWeb(new
                                {
                                    type = "READER_STATUS",
                                    requestId = reqId,
                                    ok = true,
                                    connected = true,
                                    capturing = true,
                                    readerBusy = false,
                                    readerLabel = fingerprint.ReaderProductName,
                                    message = "Lector U.are.U 4500 ya activo y capturando en segundo plano."
                                });
                                PostHardwareStatus(reqId);
                                break;
                            }
                            bool started = fingerprint.StartContinuousCapture(forceRestart);
                            PostMessageToWeb(new
                            {
                                type = "READER_STATUS",
                                requestId = reqId,
                                ok = started,
                                connected = fingerprint.IsReaderConnected,
                                capturing = fingerprint.IsCapturing,
                                readerBusy = fingerprint.IsReaderBusyConflict,
                                readerLabel = fingerprint.ReaderProductName,
                                message = fingerprint.LastStatusMessage
                            });
                            PostHardwareStatus(reqId);
                        }
                        break;

                    case "RELEASE_AND_RESTART_READER":
                    case "LIBERAR_LECTOR":
                    case "REPAIR_HARDWARE":
                        {
                            _ = Task.Run(() =>
                            {
                                var (released, detail) = fingerprint.ReleaseConflictingProcessesAndRestartService();
                                SerialPulseResult portProbe = TurnstileSerialService.ProbePortAvailability(config.comPort);
                                bool portBusyNow = !portProbe.Ok && FingerprintService.IsAcquisitionBusyMessage(portProbe.Message);
                                turnstilePortBusy = portBusyNow;
                                turnstileBusyMessage = portBusyNow ? portProbe.Message : "";
                                PostHardwareStatus(reqId);
                                PostMessageToWeb(new
                                {
                                    type = "RELEASE_READER_RESULT",
                                    requestId = reqId,
                                    ok = released,
                                    connected = fingerprint.IsReaderConnected,
                                    capturing = fingerprint.IsCapturing,
                                    readerBusy = fingerprint.IsReaderBusyConflict,
                                    turnstileBusy = turnstilePortBusy,
                                    message = detail
                                });
                            });
                        }
                        break;

                    case "SCANNER_ACTIVITY":
                        hidBarcodeActivityDetected = true;
                        PostHardwareStatus(reqId);
                        break;

                    case "OPEN_SECOND_MONITOR":
                        {
                            string url = root.TryGetProperty("url", out JsonElement uEl)
                                ? (uEl.GetString() ?? "")
                                : "";
                            OpenOrFocusSecondMonitor(url);
                        }
                        break;

                    case "CHECKIN_DISPLAY":
                        {
                            // Reenviar tarjeta de check-in (PIN / QR / manual) al segundo monitor en vivo
                            ForwardJsonToSecondMonitor(args.WebMessageAsJson);
                        }
                        break;

                    case "RELOAD_APP":
                        ReloadWebApp();
                        break;
                }
            }
            catch (Exception ex)
            {
                PostMessageToWeb(new { type = "HARDWARE_ERROR", source = "bridge", message = ex.Message });
            }
        }

        private void TryClearTurnstileBusyInBackground()
        {
            if (Interlocked.CompareExchange(ref _turnstileProbeRunningFlag, 1, 0) != 0)
            {
                return;
            }
            _ = Task.Run(() =>
            {
                try
                {
                    if (!_turnstileQueue.IsEmpty || _turnstileWorkerSemaphore.CurrentCount == 0)
                    {
                        return;
                    }
                    SerialPulseResult probe = TurnstileSerialService.ProbePortAvailability(config.comPort);
                    if (probe.Ok)
                    {
                        turnstilePortBusy = false;
                        turnstileBusyMessage = "";
                        turnstileRecovering = false;
                        PostHardwareStatus();
                    }
                }
                catch { }
                finally
                {
                    Interlocked.Exchange(ref _turnstileProbeRunningFlag, 0);
                }
            });
        }

        private void EnqueueTurnstileOpen(string port, int baud, int pulse, string cmd, string reqId)
        {
            if (_turnstileQueue.Count >= MaxTurnstileQueueDepth)
            {
                PostMessageToWeb(new
                {
                    type = "TURNSTILE_RESULT",
                    requestId = reqId,
                    ok = false,
                    opened = false,
                    busy = true,
                    port = string.IsNullOrWhiteSpace(port) ? config.comPort : port,
                    error = "Cola de pulsos de torniquete llena (máx. 4 en espera).",
                    message = "Cola de pulsos de torniquete llena (máx. 4 en espera)."
                });
                return;
            }

            _turnstileQueue.Enqueue(new TurnstilePulseRequest
            {
                Port = port,
                Baud = baud,
                PulseMs = pulse,
                Command = cmd,
                RequestId = reqId
            });

            _ = ProcessTurnstileQueueAsync();
        }

        private async Task ProcessTurnstileQueueAsync()
        {
            await _turnstileWorkerSemaphore.WaitAsync().ConfigureAwait(false);
            try
            {
                while (_turnstileQueue.TryDequeue(out TurnstilePulseRequest req))
                {
                    await ExecuteTurnstilePulseInternalAsync(
                        req.Port,
                        req.Baud,
                        req.PulseMs,
                        req.Command,
                        req.RequestId
                    ).ConfigureAwait(false);

                    // Respiro de 200ms tras cerrar el puerto COM antes del siguiente pulso
                    await Task.Delay(200).ConfigureAwait(false);
                }
            }
            finally
            {
                _turnstileWorkerSemaphore.Release();
                if (!_turnstileQueue.IsEmpty)
                {
                    _ = ProcessTurnstileQueueAsync();
                }
            }
        }

        private async Task ExecuteTurnstilePulseInternalAsync(string port, int baud, int pulse, string cmd, string reqId)
        {
            string targetPortCfg = string.IsNullOrWhiteSpace(port) ? config.comPort : port;
            SerialPulseResult res = await turnstileAdapter.OpenGateAsync(targetPortCfg, baud, pulse, cmd).ConfigureAwait(false);
            if (res.Ok)
            {
                turnstilePortBusy = false;
                turnstileBusyMessage = "";
                turnstileRecovering = false;
                PostMessageToWeb(new
                {
                    type = "TURNSTILE_RESULT",
                    requestId = reqId,
                    ok = true,
                    opened = true,
                    port = res.PortName,
                    message = res.Message
                });
            }
            else
            {
                bool isComBusy = FingerprintService.IsAcquisitionBusyMessage(res.Message);
                turnstilePortBusy = isComBusy;
                turnstileRecovering = isComBusy;
                turnstileBusyMessage = isComBusy ? res.Message : "";
                PostHardwareStatus();
                PostMessageToWeb(new
                {
                    type = "TURNSTILE_RESULT",
                    requestId = reqId,
                    ok = false,
                    opened = false,
                    busy = isComBusy,
                    port = res.PortName,
                    error = res.Message,
                    message = res.Message
                });
                PostMessageToWeb(new
                {
                    type = "HARDWARE_ERROR",
                    source = "turnstile",
                    busy = isComBusy,
                    port = res.PortName,
                    message = res.Message
                });
            }
        }

        private void HandleNativeFingerprintMatchImmediate(FingerprintMatchEventArgs e)
        {
            if (e.Matched && !string.IsNullOrWhiteSpace(e.MemberId))
            {
                // Usar únicamente datos validados en RAM (sin bloqueos ni HTTP antes de abrir)
                bool isActive = e.IsActive;
                string expiresAt = e.ExpiryDate ?? "";
                string resolvedStatus = !string.IsNullOrWhiteSpace(e.MemberStatus) ? e.MemberStatus : "active";
                string resolvedName = !string.IsNullOrWhiteSpace(e.MemberName) ? e.MemberName : "Socio";
                string resolvedGymId = !string.IsNullOrWhiteSpace(e.GymId) ? e.GymId : config.gymId;

                string checkinUuid = isActive ? Guid.NewGuid().ToString() : "";

                // 1) Encolar apertura del relevador (Fire-and-Forget serializado) y enviar bienvenida al instante (< 150ms)
                if (isActive)
                {
                    EnqueueTurnstileOpen(config.comPort, config.baudRate, config.pulseMs, config.serialCommand, "");
                }

                PostMessageToWeb(new
                {
                    type = "FINGERPRINT_MATCH",
                    matched = true,
                    gateOpened = isActive,
                    checkinId = checkinUuid,
                    verifyLatencyMs = e.VerifyLatencyMs,
                    memberId = e.MemberId,
                    memberName = resolvedName,
                    active = isActive,
                    member = new
                    {
                        id = e.MemberId,
                        name = resolvedName,
                        phone = e.Phone ?? "",
                        fingerprint_id = !string.IsNullOrWhiteSpace(e.HuellaId) ? e.HuellaId : e.MemberId,
                        status = resolvedStatus,
                        expires_at = expiresAt,
                        expiry_date = expiresAt,
                        plan = !string.IsNullOrWhiteSpace(e.Plan) ? e.Plan : "Mensualidad",
                        streak = e.Streak
                    },
                    fpHash = e.FpHash,
                    huellaId = e.HuellaId,
                    sampleBase64 = e.TemplateBase64
                });

                // 2) Encolar check-in offline en data/pending_checkins.json y subir a Supabase en Task.Run después de abrir
                if (isActive)
                {
                    syncService.QueueCheckinAndUploadInBackground(
                        e.MemberId,
                        resolvedName,
                        resolvedGymId,
                        "fingerprint",
                        checkinUuid
                    );
                }
            }
            else
            {
                PostMessageToWeb(new
                {
                    type = "FINGERPRINT_MATCH",
                    matched = false,
                    verifyLatencyMs = e.VerifyLatencyMs,
                    memberId = "",
                    templateBase64 = e.TemplateBase64,
                    sampleBase64 = e.TemplateBase64,
                    fpHash = e.FpHash,
                    huellaId = e.HuellaId
                });
            }
        }

        private async Task HandleNativeEnrollmentStepAsync(EnrollmentStepEventArgs e)
        {
            var progressPayload = new
            {
                step = e.Step,
                featuresNeeded = e.FeaturesNeeded,
                completed = e.Completed,
                failed = e.Failed,
                memberId = e.MemberId,
                message = e.Message
            };
            PostMessageToWeb(new
            {
                type = "FINGERPRINT_ENROLL_PROGRESS",
                progressPayload.step,
                progressPayload.featuresNeeded,
                progressPayload.completed,
                progressPayload.failed,
                progressPayload.memberId,
                progressPayload.message
            });
            PostMessageToWeb(new
            {
                type = "ENROLLMENT_PROGRESS",
                progressPayload.step,
                progressPayload.featuresNeeded,
                progressPayload.completed,
                progressPayload.failed,
                progressPayload.memberId,
                progressPayload.message
            });

            if (e.Completed && !string.IsNullOrWhiteSpace(e.TemplateBase64))
            {
                if (!string.IsNullOrWhiteSpace(e.MemberId) &&
                    syncService.GetCachedMembersSnapshot().Any(x => string.Equals(x.id, e.MemberId, StringComparison.OrdinalIgnoreCase)))
                {
                    await syncService.UploadFingerprintTemplateAsync(e.MemberId, config.gymId, e.TemplateBase64);
                    fingerprint.SetMembersPool(syncService.GetCachedMembersSnapshot());
                }
                PostHardwareStatus();
                PostMessageToWeb(new
                {
                    type = "ENROLLMENT_COMPLETE",
                    ok = true,
                    memberId = e.MemberId,
                    templateBase64 = e.TemplateBase64,
                    huellaId = string.IsNullOrWhiteSpace(e.HuellaId)
                        ? (!string.IsNullOrWhiteSpace(e.MemberId) ? e.MemberId : ("FP-" + e.FpHash))
                        : e.HuellaId,
                    fpHash = e.FpHash,
                    message = e.Message
                });
            }
            else if (e.Failed && (string.IsNullOrWhiteSpace(e.Message) ||
                e.Message.IndexOf("Toma movida", StringComparison.OrdinalIgnoreCase) < 0))
            {
                PostMessageToWeb(new
                {
                    type = "ENROLLMENT_ERROR",
                    ok = false,
                    memberId = e.MemberId,
                    error = e.Message
                });
            }
        }

        private void PostHardwareStatus(string reqId = "")
        {
            string[] ports = TurnstileSerialService.GetAvailablePorts();
            string resolvedPort = TurnstileSerialService.ResolveComPort(config.comPort);
            bool turnstileConnected = !string.IsNullOrWhiteSpace(resolvedPort) &&
                ports.Any(p => string.Equals(p, resolvedPort, StringComparison.OrdinalIgnoreCase));
            bool isIpTurnstile = string.Equals(config.TurnstileMode, "ip_facial", StringComparison.OrdinalIgnoreCase);
            bool effectiveTurnstileOnline = isIpTurnstile
                ? !string.IsNullOrWhiteSpace(config.TurnstileIp)
                : turnstileConnected;
            string fpHardwareState = fingerprint.ReaderHardwareState;
            string turnstileHardwareState = !effectiveTurnstileOnline
                ? "DISCONNECTED"
                : (turnstilePortBusy || turnstileRecovering)
                ? "RECOVERING"
                : "ONLINE";

            List<string> allPrinters = TicketPrinterService.GetInstalledPrinters();
            List<string> physicalPrinters = TicketPrinterService.GetPhysicalTicketPrinters();
            bool printerConnected = physicalPrinters.Count > 0;
            bool scannerConnected = HasPhysicalBarcodeScanner();

            var comObjects = TurnstileSerialService.GetDetectedPortObjects().ToArray();
            var printerObjects = allPrinters.Select(pr => new { name = pr, driver = pr, isDefault = false }).ToArray();

            PostMessageToWeb(new
            {
                type = "HARDWARE_STATUS",
                requestId = reqId,
                nativeApp = true,
                ok = true,
                online = true,
                connected = fingerprint.IsReaderConnected,
                capturing = fingerprint.IsCapturing,
                fingerprintConnected = fingerprint.IsReaderConnected,
                fingerprintState = fpHardwareState,
                readerBusy = fingerprint.IsReaderBusyConflict,
                readerConflictMessage = fingerprint.ConflictDetail,
                turnstileConnected,
                turnstileState = turnstileHardwareState,
                turnstileBusy = turnstilePortBusy,
                turnstileConflictMessage = turnstileBusyMessage,
                scannerConnected,
                printerConnected,
                readerLabel = fingerprint.ReaderProductName,
                lastStatusMessage = fingerprint.LastStatusMessage,
                sdkPath = Program.ResolvedDigitalPersonaDir,
                defaultPort = !string.IsNullOrWhiteSpace(resolvedPort) ? resolvedPort : "AUTO",
                detectedComPort = resolvedPort,
                comPorts = comObjects,
                printers = printerObjects,
                physicalPrinters = physicalPrinters.ToArray(),
                biometricReaders = fingerprint.IsReaderConnected ? new[] { fingerprint.ReaderProductName } : Array.Empty<string>(),
                cachedMembersCount = syncService.GetCachedMembersSnapshot().Count,
                enrolledTemplatesCount = fingerprint.EnrolledTemplatesCount,
                huellasDir = fingerprint.HuellasFolder
            });
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct RAWINPUTDEVICELIST
        {
            public IntPtr hDevice;
            public uint dwType;
        }

        [DllImport("user32.dll", SetLastError = true)]
        private static extern uint GetRawInputDeviceList(
            [Out] RAWINPUTDEVICELIST[] pRawInputDeviceList,
            ref uint puiNumDevices,
            uint cbSize
        );

        [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern uint GetRawInputDeviceInfo(
            IntPtr hDevice,
            uint uiCommand,
            IntPtr pData,
            ref uint pcbSize
        );

        private static bool HasPhysicalBarcodeScanner()
        {
            const uint RIM_TYPEKEYBOARD = 1;
            const uint RIM_TYPEHID = 2;
            const uint RIDI_DEVICENAME = 0x20000007;

            try
            {
                uint count = 0;
                uint structSize = (uint)Marshal.SizeOf<RAWINPUTDEVICELIST>();
                if (GetRawInputDeviceList(null, ref count, structSize) == uint.MaxValue || count == 0)
                {
                    return false;
                }

                RAWINPUTDEVICELIST[] list = new RAWINPUTDEVICELIST[count];
                if (GetRawInputDeviceList(list, ref count, structSize) == uint.MaxValue)
                {
                    return false;
                }

                for (int i = 0; i < count; i++)
                {
                    var dev = list[i];
                    if (dev.dwType != RIM_TYPEKEYBOARD && dev.dwType != RIM_TYPEHID) continue;

                    uint chars = 0;
                    GetRawInputDeviceInfo(dev.hDevice, RIDI_DEVICENAME, IntPtr.Zero, ref chars);
                    if (chars == 0) continue;

                    IntPtr buf = Marshal.AllocHGlobal((int)(chars * 2 + 4));
                    string name = "";
                    try
                    {
                        if (GetRawInputDeviceInfo(dev.hDevice, RIDI_DEVICENAME, buf, ref chars) != uint.MaxValue)
                        {
                            name = Marshal.PtrToStringUni(buf) ?? "";
                        }
                    }
                    finally
                    {
                        Marshal.FreeHGlobal(buf);
                    }

                    string upper = name.ToUpperInvariant();
                    if (string.IsNullOrEmpty(upper) || upper.Contains("RDP_KBD") || upper.Contains("ROOT#"))
                    {
                        continue;
                    }

                    // Detección estricta únicamente de escáneres USB/HID reales (Usage Page 0x008C o VID/nombre de escáner)
                    if (upper.Contains("UP:008C") ||
                        upper.Contains("BARCODE") ||
                        upper.Contains("SCANNER") ||
                        upper.Contains("ESCANER") ||
                        upper.Contains("SYMBOL") ||
                        upper.Contains("HONEYWELL") ||
                        upper.Contains("ZEBRA") ||
                        upper.Contains("DATALOGIC") ||
                        upper.Contains("NEWLAND") ||
                        upper.Contains("OPTICON") ||
                        upper.Contains("NETUM") ||
                        upper.Contains("EYOYO") ||
                        upper.Contains("INATECK") ||
                        upper.Contains("SUNLUX") ||
                        upper.Contains("VID_05E0") ||
                        upper.Contains("VID_0C2E") ||
                        upper.Contains("VID_0536") ||
                        upper.Contains("VID_05F9") ||
                        upper.Contains("VID_065A"))
                    {
                        return true;
                    }
                }

                return false;
            }
            catch
            {
                return false;
            }
        }

        private void OpenOrFocusSecondMonitor(string requestedUrl = "")
        {
            if (IsDisposed) return;

            void ExecuteOpen()
            {
                if (IsDisposed) return;
                string fallbackBase = string.IsNullOrWhiteSpace(config.appUrl)
                    ? "https://gym-tau-puce.vercel.app/admin"
                    : config.appUrl.Trim();
                string target = !string.IsNullOrWhiteSpace(requestedUrl)
                    ? requestedUrl.Trim()
                    : (fallbackBase.Contains("?") ? fallbackBase + "&view=monitor" : fallbackBase + "?view=monitor");

                if (secondMonitorForm != null && !secondMonitorForm.IsDisposed)
                {
                    if (secondMonitorForm.WindowState == FormWindowState.Minimized)
                    {
                        secondMonitorForm.WindowState = FormWindowState.Normal;
                    }
                    if (!string.IsNullOrWhiteSpace(requestedUrl))
                    {
                        secondMonitorForm.NavigateTo(target);
                    }
                    secondMonitorForm.Show();
                    secondMonitorForm.BringToFront();
                    secondMonitorForm.Activate();
                    return;
                }

                secondMonitorForm = new SecondMonitorForm(
                    sharedWebViewEnv,
                    target,
                    onWebMessageCallback: msgJson => HandleSecondaryWebMessage(msgJson)
                );
                secondMonitorForm.FormClosed += (_, _) =>
                {
                    secondMonitorForm = null;
                };
                secondMonitorForm.Show();
                PostHardwareStatus();
            }

            if (InvokeRequired)
            {
                BeginInvoke((Action)ExecuteOpen);
            }
            else
            {
                ExecuteOpen();
            }
        }

        private void HandleSecondaryWebMessage(string rawJson)
        {
            if (string.IsNullOrWhiteSpace(rawJson)) return;
            try
            {
                using JsonDocument doc = JsonDocument.Parse(rawJson);
                JsonElement root = doc.RootElement;
                string msgType = root.TryGetProperty("type", out JsonElement tEl) ? (tEl.GetString() ?? "") : "";
                if (msgType == "GET_HARDWARE_STATUS" || msgType == "DETECT_DEVICES")
                {
                    PostHardwareStatus();
                }
                else if (msgType == "OPEN_TURNSTILE")
                {
                    string port = root.TryGetProperty("port", out JsonElement pEl) ? (pEl.GetString() ?? config.comPort) : config.comPort;
                    int baud = root.TryGetProperty("baudRate", out JsonElement bEl) && bEl.TryGetInt32(out int bv) ? bv : config.baudRate;
                    int pulse = root.TryGetProperty("pulseMs", out JsonElement psEl) && psEl.TryGetInt32(out int pv) ? pv : config.pulseMs;
                    string cmd = root.TryGetProperty("command", out JsonElement cEl) ? (cEl.GetString() ?? config.serialCommand) : config.serialCommand;
                    EnqueueTurnstileOpen(port, baud, pulse, cmd, "");
                }
            }
            catch { }
        }

        private void ForwardJsonToSecondMonitor(string json)
        {
            if (IsDisposed || string.IsNullOrWhiteSpace(json)) return;
            try
            {
                if (secondMonitorForm != null && !secondMonitorForm.IsDisposed)
                {
                    secondMonitorForm.PostJsonToWeb(json);
                }
            }
            catch { }
        }

        private void PostMessageToWeb(object payload)
        {
            if (IsDisposed) return;
            string json = "";
            try
            {
                json = JsonSerializer.Serialize(payload);
            }
            catch
            {
                return;
            }

            void SendNow()
            {
                if (IsDisposed || string.IsNullOrWhiteSpace(json)) return;
                if (webReady && webView.CoreWebView2 != null)
                {
                    try
                    {
                        webView.CoreWebView2.PostWebMessageAsJson(json);
                    }
                    catch { }
                }
                ForwardJsonToSecondMonitor(json);
            }

            if (InvokeRequired)
            {
                BeginInvoke((Action)SendNow);
            }
            else
            {
                SendNow();
            }
        }

        private static bool IsMemberActive(MemberCacheEntry m)
        {
            if (m == null) return false;
            string expRaw = !string.IsNullOrWhiteSpace(m.expiry_date) ? m.expiry_date : m.expires_at;
            return FingerprintService.IsExpiryValidLocal(m.status, expRaw);
        }
    }
}
