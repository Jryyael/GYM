using System;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

namespace JsoRecepcion
{
    internal static class Program
    {
        public static string ResolvedDigitalPersonaDir = "";

        [STAThread]
        private static void Main()
        {
            try
            {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;
            }
            catch { }

            AppDomain.CurrentDomain.AssemblyResolve += ResolveDigitalPersonaAssembly;
            PreloadDigitalPersonaAssemblies();

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.ThreadException += delegate(object sender, ThreadExceptionEventArgs e)
            {
                MessageBox.Show(
                    "Ocurrió un error inesperado en J$O Recepción:\n" + e.Exception.Message,
                    "J$O Recepción",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
            };

            Application.Run(new MainForm());
        }

        private static string[] GetCandidateSdkFolders()
        {
            return new string[]
            {
                AppDomain.CurrentDomain.BaseDirectory,
                @"C:\Program Files (x86)\DigitalPersona\Bin",
                @"C:\Program Files\DigitalPersona\Bin",
                @"C:\Program Files (x86)\DigitalPersona\One Touch SDK\.NET\Bin",
                @"C:\Program Files\DigitalPersona\One Touch SDK\.NET\Bin",
                @"C:\gym 2.0\gym hdeleon 2.0"
            };
        }

        private static void PreloadDigitalPersonaAssemblies()
        {
            string[] dlls = new string[] { "DPFPShrNET.dll", "DPFPDevNET.dll", "DPFPEngNET.dll", "DPFPVerNET.dll" };
            string[] dirs = GetCandidateSdkFolders();
            for (int d = 0; d < dirs.Length; d++)
            {
                string folder = dirs[d];
                if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) continue;
                bool hasAll = true;
                for (int i = 0; i < dlls.Length; i++)
                {
                    if (!File.Exists(Path.Combine(folder, dlls[i])))
                    {
                        hasAll = false;
                        break;
                    }
                }
                if (hasAll)
                {
                    ResolvedDigitalPersonaDir = folder;
                    return;
                }
            }
        }

        private static Assembly ResolveDigitalPersonaAssembly(object sender, ResolveEventArgs args)
        {
            try
            {
                AssemblyName requested = new AssemblyName(args.Name);
                string fileName = requested.Name + ".dll";
                string[] dirs = GetCandidateSdkFolders();
                for (int i = 0; i < dirs.Length; i++)
                {
                    string folder = dirs[i];
                    if (string.IsNullOrEmpty(folder) || !Directory.Exists(folder)) continue;
                    string candidate = Path.Combine(folder, fileName);
                    if (File.Exists(candidate))
                    {
                        if (string.IsNullOrEmpty(ResolvedDigitalPersonaDir))
                        {
                            ResolvedDigitalPersonaDir = folder;
                        }
                        return Assembly.LoadFrom(candidate);
                    }
                }
            }
            catch { }
            return null;
        }
    }
}
