using System;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace JsoRecepcion
{
    public interface ITurnstileAdapter
    {
        string ModeName { get; }
        Task<SerialPulseResult> OpenGateAsync(string portOverride, int baudRate, int pulseMs, string serialCommand);
        object ProbeHealth();
    }

    public sealed class SerialTurnstileAdapter : ITurnstileAdapter
    {
        private readonly string defaultConfiguredPort;

        public SerialTurnstileAdapter(string configuredPort = "AUTO")
        {
            defaultConfiguredPort = string.IsNullOrWhiteSpace(configuredPort) ? "AUTO" : configuredPort.Trim();
        }

        public string ModeName => "serial";

        public Task<SerialPulseResult> OpenGateAsync(string portOverride, int baudRate, int pulseMs, string serialCommand)
        {
            string targetPortCfg = string.IsNullOrWhiteSpace(portOverride) ? defaultConfiguredPort : portOverride;
            return Task.Run(() =>
            {
                string resolvedPort = TurnstileSerialService.ResolveComPort(targetPortCfg);
                return TurnstileSerialService.OpenTurnstile(resolvedPort, baudRate, pulseMs, serialCommand);
            });
        }

        public object ProbeHealth()
        {
            return TurnstileSerialService.ProbePortAvailability(defaultConfiguredPort);
        }
    }

    public sealed class IpFaceTurnstileAdapter : ITurnstileAdapter
    {
        private static readonly HttpClient SharedHttp = new HttpClient
        {
            Timeout = TimeSpan.FromMilliseconds(2500)
        };

        private readonly string turnstileIp;
        private readonly int turnstilePort;
        private readonly string apiKey;

        public IpFaceTurnstileAdapter(AppConfig config)
        {
            turnstileIp = (config?.TurnstileIp ?? "").Trim();
            turnstilePort = config != null && config.TurnstileIpPort > 0 ? config.TurnstileIpPort : 80;
            apiKey = (config?.TurnstileApiKey ?? "").Trim();
        }

        public string ModeName => "ip_facial";

        public async Task<SerialPulseResult> OpenGateAsync(string portOverride, int baudRate, int pulseMs, string serialCommand)
        {
            if (string.IsNullOrWhiteSpace(turnstileIp))
            {
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = "",
                    Message = "TurnstileIp no está configurada en appsettings.json para modo ip_facial."
                };
            }

            string targetLabel = $"{turnstileIp}:{turnstilePort}";
            string endpoint = $"http://{targetLabel}/open";
            int safePulse = Math.Max(150, Math.Min(5000, pulseMs > 0 ? pulseMs : 350));
            string safeCmd = string.IsNullOrWhiteSpace(serialCommand) ? "OPEN" : serialCommand.Trim();

            try
            {
                string jsonBody = JsonSerializer.Serialize(new
                {
                    pulseMs = safePulse,
                    command = safeCmd
                });

                using var cts = new CancellationTokenSource(2500);
                using var req = new HttpRequestMessage(HttpMethod.Post, endpoint)
                {
                    Content = new StringContent(jsonBody, Encoding.UTF8, "application/json")
                };
                if (!string.IsNullOrWhiteSpace(apiKey))
                {
                    req.Headers.Add("X-API-Key", apiKey);
                }

                using HttpResponseMessage res = await SharedHttp.SendAsync(req, cts.Token);
                if (res.IsSuccessStatusCode)
                {
                    return new SerialPulseResult
                    {
                        Ok = true,
                        PortName = targetLabel,
                        Message = $"Torniquete IP facial abierto ({targetLabel})"
                    };
                }

                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = targetLabel,
                    Message = $"Terminal IP respondió HTTP {(int)res.StatusCode} ({res.ReasonPhrase})."
                };
            }
            catch (Exception ex)
            {
                return new SerialPulseResult
                {
                    Ok = false,
                    PortName = targetLabel,
                    Message = $"Error de conexión con torniquete IP ({targetLabel}): {ex.Message}"
                };
            }
        }

        public object ProbeHealth()
        {
            bool configured = !string.IsNullOrWhiteSpace(turnstileIp);
            return new
            {
                mode = ModeName,
                ok = configured,
                target = configured ? $"http://{turnstileIp}:{turnstilePort}/open" : "",
                message = configured
                    ? $"Terminal facial IP lista ({turnstileIp}:{turnstilePort})."
                    : "TurnstileIp sin configurar en appsettings.json."
            };
        }
    }
}
