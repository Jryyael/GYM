using System;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.Loader;
using System.Threading;
using System.Windows.Forms;

namespace JsoRecepcion
{
    internal static class Program
    {
        public static string ResolvedDigitalPersonaDir { get; private set; } = "";
        public static string AppInstallRoot { get; private set; } = ResolveInstallRoot();
        public static string HuellasRoot { get; private set; } = ResolveHuellasRoot();

        [STAThread]
        private static void Main()
        {
            try
            {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls13;
            }
            catch { }

            try
            {
                Directory.CreateDirectory(HuellasRoot);
            }
            catch { }

            AssemblyLoadContext.Default.Resolving += ResolveDigitalPersonaAssembly;
            PreloadDigitalPersonaDirectory();

            ApplicationConfiguration.Initialize();
            Application.ThreadException += (_, e) =>
            {
                // Resiliente ante excepciones en UI sin cerrar el programa
                Console.Error.WriteLine("[JSO UI Error] " + e.Exception.Message);
            };
            AppDomain.CurrentDomain.UnhandledException += (_, e) =>
            {
                Console.Error.WriteLine("[JSO Fatal] " + e.ExceptionObject);
            };

            Application.Run(new MainForm());
        }

        private static string ResolveInstallRoot()
        {
            string preferred = @"C:\JSO-Recepcion";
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
                    "JSO-Recepcion"
                );
                Directory.CreateDirectory(fallback);
                return fallback;
            }
        }

        private static string ResolveHuellasRoot()
        {
            string dir = Path.Combine(AppInstallRoot, "huellas");
            try
            {
                Directory.CreateDirectory(dir);
            }
            catch { }
            return dir;
        }

        private static string[] GetCandidateSdkFolders()
        {
            return new[]
            {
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
