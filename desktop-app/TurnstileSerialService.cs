using System;
using System.Collections.Generic;
using System.IO.Ports;
using System.Linq;
using System.Management;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace JsoRecepcion
{
    public static class TurnstileSerialService
    {
        private static readonly Regex ComPortInParensRegex =
            new Regex(@"\((COM\d+)\)", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private static volatile string _cachedAutoComPort = "";

        private static readonly string[] UsbSerialKeywords =
        {
            "CH340",
            "USB-SERIAL",
            "USB SERIAL",
            "CP210",
            "FTDI"
        };

        public static string[] GetAvailablePorts()
        {
            try
            {
                string[] ports = SerialPort.GetPortNames();
                Array.Sort(ports, StringComparer.OrdinalIgnoreCase);
                return ports;
            }
            catch
            {
                return Array.Empty<string>();
            }
        }

        /// <summary>
        /// Consulta WMI (Win32_PnPEntity) filtrando por CH340, USB-SERIAL, CP210, FTDI o USB Serial
        /// para extraer el (COMx) real activo en ese instante, con respaldo a SerialPort.GetPortNames().
        /// </summary>
        public static string DetectarPuertoTorniquete()
        {
            string[] activePorts = GetAvailablePorts();
            HashSet<string> activeSet = new HashSet<string>(activePorts, StringComparer.OrdinalIgnoreCase);

            try
            {
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher(
                    "SELECT Name FROM Win32_PnPEntity WHERE Name LIKE '%(COM%'"))
                using (ManagementObjectCollection collection = searcher.Get())
                {
                    foreach (ManagementBaseObject item in collection)
                    {
                        string name = (item?["Name"]?.ToString() ?? "").Trim();
                        if (string.IsNullOrWhiteSpace(name)) continue;

                        string upperName = name.ToUpperInvariant();
                        bool isUsbSerial = UsbSerialKeywords.Any(kw => upperName.Contains(kw));
                        if (!isUsbSerial) continue;

                        Match match = ComPortInParensRegex.Match(name);
                        if (!match.Success) continue;

                        string candidateCom = match.Groups[1].Value.ToUpperInvariant();
                        if (activeSet.Count == 0 || activeSet.Contains(candidateCom))
                        {
                            return candidateCom;
                        }
                    }
                }
            }
            catch
            {
                // Si WMI falla o está restringido, continuar al respaldo SerialPort.GetPortNames()
            }

            if (activePorts.Length > 0)
            {
                return (activePorts[0] ?? "").Trim().ToUpperInvariant();
            }

            return "";
        }

        public static List<object> GetDetectedPortObjects()
        {
            string[] activePorts = GetAvailablePorts();
            Dictionary<string, string> wmiLabels = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            try
            {
                using (ManagementObjectSearcher searcher = new ManagementObjectSearcher(
                    "SELECT Name FROM Win32_PnPEntity WHERE Name LIKE '%(COM%'"))
                using (ManagementObjectCollection collection = searcher.Get())
                {
                    foreach (ManagementBaseObject item in collection)
                    {
                        string name = (item?["Name"]?.ToString() ?? "").Trim();
                        if (string.IsNullOrWhiteSpace(name)) continue;
                        Match match = ComPortInParensRegex.Match(name);
                        if (!match.Success) continue;
                        string com = match.Groups[1].Value.ToUpperInvariant();
                        if (!wmiLabels.ContainsKey(com))
                        {
                            wmiLabels[com] = name;
                        }
                    }
                }
            }
            catch { }

            List<object> list = new List<object>();
            foreach (string port in activePorts)
            {
                string label = wmiLabels.TryGetValue(port, out string friendly)
                    ? friendly
                    : (port + " - Windows Serial");
                list.Add(new { port, path = port, label });
            }
            return list;
        }

        public static string ResolveComPort(string configuredPort)
        {
            string raw = (configuredPort ?? "").Trim();
            string[] activePorts = GetAvailablePorts();
            if (string.IsNullOrWhiteSpace(raw) || string.Equals(raw, "AUTO", StringComparison.OrdinalIgnoreCase))
            {
                string cached = _cachedAutoComPort;
                if (!string.IsNullOrWhiteSpace(cached) &&
                    Array.Exists(activePorts, p => string.Equals(p, cached, StringComparison.OrdinalIgnoreCase)))
                {
                    return cached;
                }
                string detected = DetectarPuertoTorniquete();
                _cachedAutoComPort = detected ?? "";
                return detected;
            }

            string exact = Array.Find(activePorts, p => string.Equals(p, raw, StringComparison.OrdinalIgnoreCase));
            if (!string.IsNullOrWhiteSpace(exact))
            {
                return exact.ToUpperInvariant();
            }

            // Si el puerto configurado ya no existe (ej. se cambió de entrada USB), autodetección CH340 en tiempo real
            string fallback = DetectarPuertoTorniquete();
            _cachedAutoComPort = fallback ?? "";
            return fallback;
        }

        public static SerialPulseResult ProbePortAvailability(string configuredPort)
        {
            string targetPort = ResolveComPort(configuredPort);
            if (string.IsNullOrWhiteSpace(targetPort))
            {
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = "",
                    Message = "Sin puerto COM USB-Serial conectado."
                };
            }
            try
            {
                using (var port = new SerialPort(targetPort, 9600))
                {
                    port.ReadTimeout = 300;
                    port.WriteTimeout = 300;
                    port.Open();
                    if (port.IsOpen) port.Close();
                }
                return new SerialPulseResult
                {
                    Ok = true,
                    PortName = targetPort,
                    Message = "Puerto " + targetPort + " libre y listo."
                };
            }
            catch (UnauthorizedAccessException)
            {
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = targetPort,
                    Message = "Puerto " + targetPort + " ocupado/bloqueado por otro programa."
                };
            }
            catch (Exception ex)
            {
                _cachedAutoComPort = "";
                string raw = ex.Message ?? "";
                string lower = raw.ToLowerInvariant();
                if (lower.Contains("access is denied") || lower.Contains("acceso denegado") || lower.Contains("in use") || lower.Contains("en uso"))
                {
                    return new SerialPulseResult
                    {
                        Ok = false,
                        PortName = targetPort,
                        Message = "Puerto " + targetPort + " ocupado/bloqueado por otro programa."
                    };
                }
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = targetPort,
                    Message = raw
                };
            }
        }

        public static SerialPulseResult OpenTurnstile(string portName, int baudRate = 9600, int pulseMs = 350, string command = "OPEN")
        {
            return OpenTurnstileAsync(portName, baudRate, pulseMs, command).GetAwaiter().GetResult();
        }

        public static async Task<SerialPulseResult> OpenTurnstileAsync(string portName, int baudRate = 9600, int pulseMs = 350, string command = "OPEN")
        {
            string targetPort = ResolveComPort(portName);
            if (string.IsNullOrWhiteSpace(targetPort))
            {
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = "",
                    Message = "No se detectó ningún torniquete USB-Serial (CH340 / COM) conectado."
                };
            }

            int safeBaud = baudRate > 0 ? baudRate : 9600;
            int safePulse = Math.Max(150, Math.Min(3000, pulseMs > 0 ? pulseMs : 350));
            string safeCmd = string.IsNullOrWhiteSpace(command) ? "OPEN" : command.Trim();

            try
            {
                using (var port = new SerialPort(targetPort, safeBaud))
                {
                    port.DtrEnable = false;
                    port.RtsEnable = false;
                    port.ReadTimeout = 1000;
                    port.WriteTimeout = 1000;
                    port.Open();

                    port.DtrEnable = true;
                    port.RtsEnable = true;

                    if (string.Equals(safeCmd, "BYTE_01", StringComparison.OrdinalIgnoreCase))
                    {
                        port.Write(new byte[] { 0x01 }, 0, 1);
                    }
                    else if (string.Equals(safeCmd, "RELAY_HEX", StringComparison.OrdinalIgnoreCase))
                    {
                        port.Write(new byte[] { 0xA0, 0x01, 0x01, 0xA2 }, 0, 4);
                    }
                    else
                    {
                        port.Write(safeCmd + "\r\n");
                    }

                    await Task.Delay(safePulse).ConfigureAwait(false);
                    port.DtrEnable = false;
                    port.RtsEnable = false;
                    if (port.IsOpen)
                    {
                        port.Close();
                    }
                }

                return new SerialPulseResult
                {
                    Ok = true,
                    PortName = targetPort,
                    Message = "Torniquete abierto en " + targetPort + " (" + safePulse + " ms)"
                };
            }
            catch (UnauthorizedAccessException)
            {
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = targetPort,
                    Message = "Puerto ocupado por otra aplicación (" + targetPort + "). Cierra otros monitores seriales."
                };
            }
            catch (Exception ex)
            {
                _cachedAutoComPort = "";
                string raw = ex.Message ?? "";
                string lower = raw.ToLowerInvariant();
                if (lower.Contains("access is denied") || lower.Contains("acceso denegado") || lower.Contains("in use") || lower.Contains("en uso"))
                {
                    return new SerialPulseResult
                    {
                        Ok = false,
                        PortName = targetPort,
                        Message = "Puerto ocupado por otra aplicación (" + targetPort + "). Cierra otros monitores seriales."
                    };
                }
                if (lower.Contains("does not exist") || lower.Contains("not found") || lower.Contains("no existe"))
                {
                    return new SerialPulseResult
                    {
                        Ok = false,
                        PortName = targetPort,
                        Message = "Puerto no encontrado (" + targetPort + "). Verifica el cable USB CH340."
                    };
                }
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = targetPort,
                    Message = "Error en " + targetPort + ": " + raw
                };
            }
        }
    }
}
