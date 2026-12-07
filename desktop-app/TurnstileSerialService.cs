using System;
using System.IO.Ports;
using System.Threading;

namespace JsoRecepcion
{
    public class SerialPulseResult
    {
        public bool Ok { get; set; }
        public string PortName { get; set; }
        public string Message { get; set; }
    }

    public static class TurnstileSerialService
    {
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
                return new string[0];
            }
        }

        public static SerialPulseResult OpenTurnstile(string portName, int baudRate = 9600, int pulseMs = 350, string command = "OPEN")
        {
            string targetPort = string.IsNullOrWhiteSpace(portName) ? "COM5" : portName.Trim().ToUpperInvariant();
            int safeBaud = baudRate > 0 ? baudRate : 9600;
            int safePulse = Math.Max(150, Math.Min(3000, pulseMs > 0 ? pulseMs : 350));
            string safeCmd = string.IsNullOrWhiteSpace(command) ? "OPEN" : command.Trim();

            SerialPort sp = null;
            try
            {
                sp = new SerialPort(targetPort, safeBaud);
                sp.DtrEnable = false;
                sp.RtsEnable = false;
                sp.ReadTimeout = 1000;
                sp.WriteTimeout = 1000;
                sp.Open();

                sp.DtrEnable = true;
                sp.RtsEnable = true;

                if (string.Equals(safeCmd, "BYTE_01", StringComparison.OrdinalIgnoreCase))
                {
                    sp.Write(new byte[] { 0x01 }, 0, 1);
                }
                else if (string.Equals(safeCmd, "RELAY_HEX", StringComparison.OrdinalIgnoreCase))
                {
                    sp.Write(new byte[] { 0xA0, 0x01, 0x01, 0xA2 }, 0, 4);
                }
                else
                {
                    sp.Write(safeCmd + "\r\n");
                }

                Thread.Sleep(safePulse);
                sp.DtrEnable = false;
                sp.RtsEnable = false;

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
                    Message = "Cierra el programa viejo Gimnasio.exe para liberar " + targetPort
                };
            }
            catch (Exception ex)
            {
                string raw = ex.Message ?? "";
                string lower = raw.ToLowerInvariant();
                if (lower.Contains("access is denied") || lower.Contains("acceso denegado") || lower.Contains("in use") || lower.Contains("en uso"))
                {
                    return new SerialPulseResult
                    {
                        Ok = false,
                        PortName = targetPort,
                        Message = "Cierra el programa viejo Gimnasio.exe para liberar " + targetPort
                    };
                }
                if (lower.Contains("does not exist") || lower.Contains("not found") || lower.Contains("no existe"))
                {
                    return new SerialPulseResult
                    {
                        Ok = false,
                        PortName = targetPort,
                        Message = "Puerto no encontrado (" + targetPort + ")"
                    };
                }
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = targetPort,
                    Message = "Error en " + targetPort + ": " + raw
                };
            }
            finally
            {
                try
                {
                    if (sp != null && sp.IsOpen) sp.Close();
                }
                catch { }
                try
                {
                    if (sp != null) sp.Dispose();
                }
                catch { }
            }
        }
    }
}
