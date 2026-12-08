using System;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace JsoRecepcion
{
    /// <summary>
    /// Ventana secundaria de Kiosco / Segundo Monitor.
    /// NO instancia DPFP ni SerialPort: únicamente renderiza WebView2 compartiendo CoreWebView2Environment.
    /// </summary>
    public class SecondMonitorForm : Form
    {
        private readonly WebView2 webView;
        private readonly CoreWebView2Environment sharedEnv;
        private readonly string initialUrl;
        private readonly Action<string> onWebMessageCallback;
        private bool webReady;

        public SecondMonitorForm(
            CoreWebView2Environment env,
            string targetUrl,
            Action<string> onWebMessageCallback = null)
        {
            sharedEnv = env;
            initialUrl = string.IsNullOrWhiteSpace(targetUrl)
                ? "https://gym-tau-puce.vercel.app/admin?view=monitor"
                : targetUrl.Trim();
            this.onWebMessageCallback = onWebMessageCallback;

            Text = "J$O GymFlow OS — Segundo Monitor (Vista Socio)";
            MinimumSize = new Size(960, 600);
            BackColor = Color.FromArgb(10, 10, 10);
            StartPosition = FormStartPosition.Manual;

            TryLoadAppIcon();
            PositionOnSecondaryOrCenter();

            webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(10, 10, 10)
            };
            Controls.Add(webView);

            FormClosing += (_, _) =>
            {
                try { webView.Dispose(); } catch { }
            };

            Load += async (_, _) => await InitializeAsync();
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

        private void PositionOnSecondaryOrCenter()
        {
            try
            {
                Screen secondary = Screen.AllScreens.FirstOrDefault(s => !s.Primary);
                if (secondary != null)
                {
                    Bounds = secondary.Bounds;
                    WindowState = FormWindowState.Maximized;
                }
                else
                {
                    Size = new Size(1200, 740);
                    Rectangle wa = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1280, 800);
                    Location = new Point(
                        wa.Left + Math.Max(0, (wa.Width - Width) / 2),
                        wa.Top + Math.Max(0, (wa.Height - Height) / 2)
                    );
                }
            }
            catch { }
        }

        private async System.Threading.Tasks.Task InitializeAsync()
        {
            try
            {
                CoreWebView2Environment env = sharedEnv;
                if (env == null)
                {
                    Directory.CreateDirectory(Program.WebViewDataRoot);
                    env = await CoreWebView2Environment.CreateAsync(null, Program.WebViewDataRoot);
                }
                await webView.EnsureCoreWebView2Async(env);

                webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
                webView.CoreWebView2.Settings.AreDevToolsEnabled = true;
                webView.CoreWebView2.Settings.AreBrowserAcceleratorKeysEnabled = true;
                webView.CoreWebView2.Settings.IsStatusBarEnabled = false;

                webView.CoreWebView2.WebMessageReceived += (_, args) =>
                {
                    try
                    {
                        onWebMessageCallback?.Invoke(args.WebMessageAsJson);
                    }
                    catch { }
                };

                webView.CoreWebView2.NavigationCompleted += (_, _) =>
                {
                    webReady = true;
                };

                webView.Source = new Uri(initialUrl);
            }
            catch { }
        }

        public void NavigateTo(string url)
        {
            if (IsDisposed || string.IsNullOrWhiteSpace(url)) return;
            try
            {
                if (InvokeRequired)
                {
                    BeginInvoke((Action)(() => NavigateTo(url)));
                    return;
                }
                if (webView.CoreWebView2 != null)
                {
                    webView.CoreWebView2.Navigate(url);
                }
                else
                {
                    webView.Source = new Uri(url);
                }
            }
            catch { }
        }

        public void PostJsonToWeb(string json)
        {
            if (IsDisposed || string.IsNullOrWhiteSpace(json)) return;

            void SendNow()
            {
                if (!webReady || webView.CoreWebView2 == null || IsDisposed) return;
                try
                {
                    webView.CoreWebView2.PostWebMessageAsJson(json);
                }
                catch { }
            }

            try
            {
                if (InvokeRequired)
                {
                    BeginInvoke((Action)SendNow);
                }
                else
                {
                    SendNow();
                }
            }
            catch { }
        }
    }
}
