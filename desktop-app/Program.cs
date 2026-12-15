using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Runtime.Loader;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace JsoRecepcion
{
    internal static class Program
    {
        private static readonly object CrashLogLock = new object();

        public static string ResolvedDigitalPersonaDir { get; private set; } = "";
        public static string AppInstallRoot { get; private set; } = ResolveInstallRoot();
        public static string HuellasRoot { get; private set; } = ResolveHuellasRoot();
        public static string WebViewDataRoot { get; private set; } = ResolveWebViewDataRoot();

        [DllImport("user32.dll")]
        private static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        private static extern bool ShowWindowAsync(IntPtr hWnd, int nCmdShow);

        [STAThread]
        private static void Main()
        {
            using Mutex singleInstanceMutex = new Mutex(true, "Global\\JSO_Recepcion_SingleInstance", out bool isFirstInstance);
            if (!isFirstInstance)
            {
                TryFocusExistingInstance();
                return;
            }

            try
            {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls13;
            }
            catch { }

            try
            {
                Directory.CreateDirectory(HuellasRoot);
                Directory.CreateDirectory(WebViewDataRoot);
            }
            catch { }

            AssemblyLoadContext.Default.Resolving += ResolveDigitalPersonaAssembly;
            PreloadDigitalPersonaDirectory();

            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            ApplicationConfiguration.Initialize();
            Application.ThreadException += (_, e) =>
            {
                // Resiliente ante excepciones recuperables en UI sin cerrar el proceso
                LogCrash("UI ThreadException", e?.Exception);
            };
            AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            {
                Exception ex = e?.ExceptionObject as Exception
                    ?? new Exception(e?.ExceptionObject?.ToString() ?? "Unknown unhandled object");
                LogCrash("AppDomain UnhandledException", ex);
            };
            TaskScheduler.UnobservedTaskException += (_, e) =>
            {
                LogCrash("TaskScheduler UnobservedTaskException", e?.Exception);
                e?.SetObserved();
            };

            Application.Run(new MainForm());
        }

        private static void LogCrash(string source, Exception ex)
        {
            try
            {
                string logPath = Path.Combine(AppContext.BaseDirectory, "crash.log");
                string timestamp = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff");
                string detail = ex != null ? ex.ToString() : "(Sin detalles de excepción)";
                string entry =
                    $"[{timestamp}] [{source}] {(ex?.GetType().FullName ?? "Exception")}: {ex?.Message ?? "Sin mensaje"}{Environment.NewLine}" +
                    $"{detail}{Environment.NewLine}" +
                    $"------------------------------------------------------------{Environment.NewLine}";

                lock (CrashLogLock)
                {
                    File.AppendAllText(logPath, entry);
                }
                Console.Error.WriteLine($"[JSO {source}] {ex?.Message ?? detail}");
            }
            catch
            {
                // Nunca provocar una segunda excepción al escribir en crash.log
            }
        }

        private static string ResolveInstallRoot()
        {
            string baseDir = (AppDomain.CurrentDomain.BaseDirectory ?? AppContext.BaseDirectory ?? "")
                .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            if (!string.IsNullOrWhiteSpace(baseDir) && Directory.Exists(baseDir))
            {
                return baseDir;
            }
            return AppContext.BaseDirectory;
        }

        private static string ResolveHuellasRoot()
        {
            string dir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "huellas");
            try
            {
                Directory.CreateDirectory(dir);
            }
            catch { }
            return dir;
        }

        private static string ResolveWebViewDataRoot()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string preferred = Path.Combine(baseDir, "webview-data");
            try
            {
                Directory.CreateDirectory(preferred);
                string probe = Path.Combine(preferred, ".write_test");
                File.WriteAllText(probe, "ok");
                File.Delete(probe);
                return preferred;
            }
            catch
            {
                string fallback = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "JSO-Recepcion",
                    "webview-data"
                );
                try { Directory.CreateDirectory(fallback); } catch { }
                return fallback;
            }
        }

        private static void TryFocusExistingInstance()
        {
            try
            {
                Process current = Process.GetCurrentProcess();
                foreach (Process p in Process.GetProcessesByName(current.ProcessName))
                {
                    if (p.Id != current.Id && p.MainWindowHandle != IntPtr.Zero)
                    {
                        ShowWindowAsync(p.MainWindowHandle, 9); // SW_RESTORE
                        SetForegroundWindow(p.MainWindowHandle);
                        break;
                    }
                }
            }
            catch { }
        }

        private static string[] GetCandidateSdkFolders()
        {
            return new[]
            {
                AppDomain.CurrentDomain.BaseDirectory,
                AppContext.BaseDirectory,
                AppInstallRoot,
                @"C:\Program Files (x86)\DigitalPersona\Bin",
                @"C:\Program Files\DigitalPersona\Bin",
                @"C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin",
                @"C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin",
                @"C:\gym 2.0\gym hdeleon 2.0"
            };
        }

        private static void PreloadDigitalPersonaDirectory()
        {
            string[] dlls = { "DPFPShrNET.dll", "DPFPDevNET.dll", "DPFPEngNET.dll", "DPFPVerNET.dll" };
            foreach (string dir in GetCandidateSdkFolders())
            {
                if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) continue;
                bool hasAll = true;
                foreach (string d in dlls)
                {
                    if (!File.Exists(Path.Combine(dir, d)))
                    {
                        hasAll = false;
                        break;
                    }
                }
                if (hasAll)
                {
                    ResolvedDigitalPersonaDir = dir;
                    return;
                }
            }
        }

        private static Assembly ResolveDigitalPersonaAssembly(AssemblyLoadContext context, AssemblyName name)
        {
            try
            {
                string fileName = name.Name + ".dll";
                foreach (string dir in GetCandidateSdkFolders())
                {
                    if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) continue;
                    string candidate = Path.Combine(dir, fileName);
                    if (File.Exists(candidate))
                    {
                        if (string.IsNullOrEmpty(ResolvedDigitalPersonaDir))
                        {
                            ResolvedDigitalPersonaDir = dir;
                        }
                        return context.LoadFromAssemblyPath(candidate);
                    }
                }
            }
            catch { }
            return null;
        }
    }
}
