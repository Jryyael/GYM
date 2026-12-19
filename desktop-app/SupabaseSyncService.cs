using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace JsoRecepcion
{
    public class SupabaseSyncService : IDisposable
    {
        private readonly object syncLock = new object();
        private readonly object checkinQueueLock = new object();
        private readonly SemaphoreSlim checkinFlushLock = new SemaphoreSlim(1, 1);
        private readonly HttpClient http;
        private readonly JsonSerializerOptions jsonOpts = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
            WriteIndented = false
        };

        private AppConfig config;
        private List<MemberCacheEntry> members = new List<MemberCacheEntry>();
        private CancellationTokenSource realtimeCts;
        private Task realtimeTask;
        private DateTime lastRealtimeTriggerUtc = DateTime.MinValue;

        public event EventHandler MembersRealtimeChanged;

        public string DataFolder { get; private set; }
        public string MembersCachePath { get; private set; }
        public string PendingCheckinsPath { get; private set; }
        public string PendingOpsPath { get; private set; }
        public string ConfigPath { get; private set; }

        public SupabaseSyncService()
        {
            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            DataFolder = Path.Combine(baseDir, "data");
            Directory.CreateDirectory(DataFolder);

            MembersCachePath = Path.Combine(DataFolder, "members_cache.json");
            PendingCheckinsPath = Path.Combine(DataFolder, "pending_checkins.json");
            PendingOpsPath = Path.Combine(DataFolder, "pending_ops.json");
            ConfigPath = Path.Combine(baseDir, "appsettings.json");

            config = LoadConfig();
            members = LoadMembersCache();

            http = new HttpClient();
            http.Timeout = TimeSpan.FromSeconds(12);
        }

        public AppConfig GetConfig()
        {
            return config;
        }

        public AppConfig LoadConfig()
        {
            lock (syncLock)
            {
                try
                {
                    if (File.Exists(ConfigPath))
                    {
                        string raw = File.ReadAllText(ConfigPath, Encoding.UTF8);
                        AppConfig parsed = JsonSerializer.Deserialize<AppConfig>(raw, jsonOpts);
                        if (parsed != null)
                        {
                            if (string.IsNullOrWhiteSpace(parsed.appUrl)) parsed.appUrl = "https://gym-tau-puce.vercel.app/admin";
                            if (string.IsNullOrWhiteSpace(parsed.gymId)) parsed.gymId = "default";
                            if (string.IsNullOrWhiteSpace(parsed.comPort)) parsed.comPort = "AUTO";
                            if (parsed.baudRate <= 0) parsed.baudRate = 9600;
                            if (parsed.pulseMs <= 0) parsed.pulseMs = 350;
                            if (parsed.syncIntervalSeconds <= 0) parsed.syncIntervalSeconds = 10;
                            if (string.IsNullOrWhiteSpace(parsed.TurnstileMode)) parsed.TurnstileMode = "serial";
                            if (parsed.TurnstileIpPort <= 0) parsed.TurnstileIpPort = 80;
                            return parsed;
                        }
                    }
                }
                catch { }
                return new AppConfig();
            }
        }

        public List<MemberCacheEntry> GetCachedMembersSnapshot()
        {
            lock (syncLock)
            {
                return new List<MemberCacheEntry>(members);
            }
        }

        public void MergeWebMembersCache(string gymId, List<MemberCacheEntry> incoming)
        {
            if (incoming == null) return;
            lock (syncLock)
            {
                if (!string.IsNullOrWhiteSpace(gymId))
                {
                    config.gymId = gymId.Trim();
                }
                foreach (MemberCacheEntry m in incoming)
                {
                    if (m == null) continue;
                    m.phone = (m.phone ?? "").Trim();
                    string exp = !string.IsNullOrWhiteSpace(m.expires_at) ? m.expires_at : (m.expiry_date ?? "");
                    m.expires_at = exp;
                    if (string.IsNullOrWhiteSpace(m.expiry_date)) m.expiry_date = exp;
                    string rawFpId = (m.fingerprint_id ?? "").Trim();
                    if ((string.IsNullOrWhiteSpace(rawFpId) || string.Equals(rawFpId, "ACTIVA", StringComparison.OrdinalIgnoreCase)) &&
                        !string.IsNullOrWhiteSpace(m.fingerprint_template))
                    {
                        m.fingerprint_id = (m.id ?? "").Trim();
                    }
                }
                members = incoming;
                SaveMembersCacheUnsafe(members);
            }
        }

        public void UpdateLocalFingerprint(
            string memberId,
            string templateBase64,
            string memberName = "",
            string status = "",
            string gymId = "",
            bool isAlternate = false,
            string fingerId = "")
        {
            if (string.IsNullOrWhiteSpace(memberId)) return;
            lock (syncLock)
            {
                string cleanId = memberId.Trim();
                string cleanTpl = (templateBase64 ?? "").Trim();
                string cleanFpId = string.IsNullOrWhiteSpace(fingerId) ? cleanId : fingerId.Trim();
                MemberCacheEntry found = members.Find(m => string.Equals(m.id, cleanId, StringComparison.OrdinalIgnoreCase));
                if (found != null)
                {
                    if (isAlternate && !string.IsNullOrWhiteSpace(cleanTpl))
                    {
                        if (string.IsNullOrWhiteSpace(found.fingerprint_template_alt))
                        {
                            found.fingerprint_template_alt = cleanTpl;
                        }
                        if (found.fingerprint_templates == null)
                        {
                            found.fingerprint_templates = new List<MemberFingerprintEntry>();
                        }
                        found.fingerprint_templates.Add(new MemberFingerprintEntry
                        {
                            id = string.IsNullOrWhiteSpace(cleanFpId) ? Guid.NewGuid().ToString() : cleanFpId,
                            member_id = cleanId,
                            fingerprint_id = cleanFpId,
                            fingerprint_template = cleanTpl,
                            finger_label = "Alternativa",
                            updated_at = DateTime.UtcNow.ToString("o")
                        });
                    }
                    else
                    {
                        found.fingerprint_template = cleanTpl;
                        found.fingerprint_id = string.IsNullOrWhiteSpace(cleanTpl) ? "" : cleanFpId;
                        if (string.IsNullOrWhiteSpace(cleanTpl))
                        {
                            found.fingerprint_template_alt = "";
                            found.fingerprint_templates = new List<MemberFingerprintEntry>();
                        }
                    }
                    if (!string.IsNullOrWhiteSpace(memberName)) found.name = memberName.Trim();
                    if (!string.IsNullOrWhiteSpace(status)) found.status = status.Trim();
                    found.updated_at = DateTime.UtcNow.ToString("o");
                }
                else
                {
                    members.Add(new MemberCacheEntry
                    {
                        id = cleanId,
                        name = string.IsNullOrWhiteSpace(memberName) ? "Socio" : memberName.Trim(),
                        gym_id = string.IsNullOrWhiteSpace(gymId) ? config.gymId : gymId.Trim(),
                        status = string.IsNullOrWhiteSpace(status) ? "active" : status.Trim(),
                        fingerprint_id = string.IsNullOrWhiteSpace(cleanTpl) ? "" : cleanFpId,
                        fingerprint_template = isAlternate ? "" : cleanTpl,
                        fingerprint_template_alt = isAlternate ? cleanTpl : "",
                        updated_at = DateTime.UtcNow.ToString("o")
                    });
                }
                SaveMembersCacheUnsafe(members);
            }
        }

        public Task<bool> SyncMembers() => SyncFromSupabaseAsync();

        public async Task<bool> SyncFromSupabaseAsync()
        {
            await FlushPendingCheckinsAsync();
            await FlushPendingOpsAsync();

            string restBase = (config.supabaseUrl ?? "").Trim().TrimEnd('/') + "/rest/v1";
            string key = (config.supabaseAnonKey ?? "").Trim();
            if (string.IsNullOrWhiteSpace(restBase) || string.IsNullOrWhiteSpace(key))
            {
                return false;
            }

            try
            {
                string scope = string.IsNullOrWhiteSpace(config.gymId) ? "default" : config.gymId.Trim();
                string gymFilterQuery = string.Equals(scope, "default", StringComparison.OrdinalIgnoreCase)
                    ? "gym_id=in.(default,black-horse)"
                    : ("gym_id=eq." + Uri.EscapeDataString(scope));
                string fpGymFilterQuery = string.Equals(scope, "default", StringComparison.OrdinalIgnoreCase)
                    ? "gym_id=in.(default,black-horse)"
                    : ("gym_id=eq." + Uri.EscapeDataString(scope));
                string colsWithAlt = "id,name,phone,gym_id,status,plan,expiry_date,streak,best_streak,last_checkin,photo_url,fingerprint_id,fingerprint_template,fingerprint_template_alt,updated_at";
                string colsLegacy = "id,name,phone,gym_id,status,plan,expiry_date,streak,fingerprint_id,fingerprint_template,updated_at";
                string url = restBase + "/members?select=" + colsWithAlt + "&" + gymFilterQuery + "&deleted_at=is.null&order=name.asc&limit=5000";

                using HttpRequestMessage req = CreateRequest(HttpMethod.Get, url, key, null, null);
                using HttpResponseMessage res = await http.SendAsync(req);
                HttpResponseMessage activeRes = res;
                HttpResponseMessage fallbackAltRes = null;
                if (!res.IsSuccessStatusCode)
                {
                    string legacyUrl = restBase + "/members?select=" + colsLegacy + "&" + gymFilterQuery + "&deleted_at=is.null&order=name.asc&limit=5000";
                    using HttpRequestMessage reqLegacy = CreateRequest(HttpMethod.Get, legacyUrl, key, null, null);
                    fallbackAltRes = await http.SendAsync(reqLegacy);
                    activeRes = fallbackAltRes;
                    if (!activeRes.IsSuccessStatusCode)
                    {
                        fallbackAltRes.Dispose();
                        return false;
                    }
                }

                string body = await activeRes.Content.ReadAsStringAsync();
                fallbackAltRes?.Dispose();
                List<MemberCacheEntry> pulled = JsonSerializer.Deserialize<List<MemberCacheEntry>>(body, jsonOpts) ?? new List<MemberCacheEntry>();
                if (pulled.Count == 0 && string.Equals(scope, "default", StringComparison.OrdinalIgnoreCase))
                {
                    string fallbackUrl = restBase + "/members?select=" + colsLegacy + "&deleted_at=is.null&order=name.asc&limit=5000";
                    using HttpRequestMessage req2 = CreateRequest(HttpMethod.Get, fallbackUrl, key, null, null);
                    using HttpResponseMessage res2 = await http.SendAsync(req2);
                    if (res2.IsSuccessStatusCode)
                    {
                        string b2 = await res2.Content.ReadAsStringAsync();
                        pulled = JsonSerializer.Deserialize<List<MemberCacheEntry>>(b2, jsonOpts) ?? pulled;
                    }
                }

                // Precargar también registros adicionales de public.member_fingerprints (silencioso si aún no existe la tabla)
                Dictionary<string, List<MemberFingerprintEntry>> extraByMember =
                    new Dictionary<string, List<MemberFingerprintEntry>>(StringComparer.OrdinalIgnoreCase);
                try
                {
                    string fpCols = "id,member_id,fingerprint_id,fingerprint_template,finger_label,updated_at";
                    string fpUrl = restBase + "/member_fingerprints?select=" + fpCols + "&" + fpGymFilterQuery + "&limit=10000";
                    using HttpRequestMessage fpReq = CreateRequest(HttpMethod.Get, fpUrl, key, null, null);
                    using HttpResponseMessage fpRes = await http.SendAsync(fpReq);
                    if (fpRes.IsSuccessStatusCode)
                    {
                        string fpBody = await fpRes.Content.ReadAsStringAsync();
                        List<MemberFingerprintEntry> fpRows =
                            JsonSerializer.Deserialize<List<MemberFingerprintEntry>>(fpBody, jsonOpts) ?? new List<MemberFingerprintEntry>();
                        foreach (MemberFingerprintEntry row in fpRows)
                        {
                            if (row == null || string.IsNullOrWhiteSpace(row.member_id) || string.IsNullOrWhiteSpace(row.fingerprint_template) || row.fingerprint_template.Trim().Length <= 20)
                            {
                                continue;
                            }
                            string mid = row.member_id.Trim();
                            if (!extraByMember.TryGetValue(mid, out List<MemberFingerprintEntry> bucket))
                            {
                                bucket = new List<MemberFingerprintEntry>();
                                extraByMember[mid] = bucket;
                            }
                            bucket.Add(row);
                        }
                    }
                }
                catch { }

                lock (syncLock)
                {
                    if (pulled.Count > 0)
                    {
                        foreach (MemberCacheEntry incoming in pulled)
                        {
                            if (incoming != null)
                            {
                                string exp = !string.IsNullOrWhiteSpace(incoming.expires_at)
                                    ? incoming.expires_at
                                    : (incoming.expiry_date ?? "");
                                incoming.expires_at = exp;
                                if (string.IsNullOrWhiteSpace(incoming.expiry_date)) incoming.expiry_date = exp;
                                if (!string.IsNullOrWhiteSpace(incoming.id) &&
                                    extraByMember.TryGetValue(incoming.id.Trim(), out List<MemberFingerprintEntry> extras))
                                {
                                    incoming.fingerprint_templates = extras;
                                }
                            }
                            if (incoming == null || string.IsNullOrWhiteSpace(incoming.fingerprint_template) || string.IsNullOrWhiteSpace(incoming.fingerprint_template_alt))
                            {
                                MemberCacheEntry localExisting = members.Find(m =>
                                    incoming != null && string.Equals(m.id, incoming.id, StringComparison.OrdinalIgnoreCase)
                                );
                                if (localExisting != null &&
                                    DateTime.TryParse(localExisting.updated_at, out DateTime locDt) &&
                                    (DateTime.UtcNow - locDt.ToUniversalTime()).TotalSeconds < 120)
                                {
                                    if (incoming != null && string.IsNullOrWhiteSpace(incoming.fingerprint_template) && !string.IsNullOrWhiteSpace(localExisting.fingerprint_template))
                                    {
                                        incoming.fingerprint_template = localExisting.fingerprint_template;
                                    }
                                    if (incoming != null && string.IsNullOrWhiteSpace(incoming.fingerprint_template_alt) && !string.IsNullOrWhiteSpace(localExisting.fingerprint_template_alt))
                                    {
                                        incoming.fingerprint_template_alt = localExisting.fingerprint_template_alt;
                                    }
                                }
                            }
                        }
                        members = pulled;
                        SaveMembersCacheUnsafe(members);
                    }
                }
                return true;
            }
            catch
            {
                return false;
            }
        }

        public async Task<bool> UploadFingerprintTemplateAsync(string memberId, string gymId, string templateBase64)
        {
            if (string.IsNullOrWhiteSpace(templateBase64) || templateBase64.Trim().Length <= 20)
            {
                return false;
            }
            UpdateLocalFingerprint(memberId, templateBase64, "", "", gymId);
            string scope = string.IsNullOrWhiteSpace(gymId) ? config.gymId : gymId.Trim();
            bool ok = await TryPatchFingerprintAsync(memberId, scope, templateBase64);
            if (!ok)
            {
                EnqueueOp(new PendingCloudOp
                {
                    opId = Guid.NewGuid().ToString(),
                    kind = "fingerprint",
                    gym_id = scope,
                    member_id = memberId,
                    fingerprint_template = templateBase64 ?? "",
                    created_at = DateTime.UtcNow.ToString("o")
                });
            }
            return ok;
        }

        /// <summary>
        /// Cola persistente offline-first: guarda el check-in con UUID único en `data\pending_checkins.json`
        /// ANTES de subirlo en segundo plano (`Task.Run`) a `public.checkins`, eliminándolo del archivo local
        /// únicamente tras confirmar éxito HTTP en Supabase.
        /// </summary>
        private PendingCloudOp CreateCheckinOp(
            string memberId,
            string memberName,
            string gymId,
            string method,
            string explicitOpId)
        {
            string scope = string.IsNullOrWhiteSpace(gymId) ? config.gymId : gymId.Trim();
            string opId = Guid.TryParse(explicitOpId, out Guid parsedId)
                ? parsedId.ToString()
                : Guid.NewGuid().ToString();
            return new PendingCloudOp
            {
                opId = opId,
                kind = "checkin",
                gym_id = string.IsNullOrWhiteSpace(scope) ? "default" : scope,
                member_id = memberId.Trim(),
                member_name = string.IsNullOrWhiteSpace(memberName) ? "Socio" : memberName.Trim(),
                method = string.IsNullOrWhiteSpace(method) ? "fingerprint" : method.Trim(),
                created_at = DateTime.UtcNow.ToString("o")
            };
        }

        public string QueueCheckinAndUploadInBackground(
            string memberId,
            string memberName,
            string gymId,
            string method = "fingerprint",
            string explicitOpId = null)
        {
            if (string.IsNullOrWhiteSpace(memberId)) return "";
            PendingCloudOp record = CreateCheckinOp(memberId, memberName, gymId, method, explicitOpId);

            // Despachar guardado offline en cola y subida HTTP a Supabase sin bloquear la apertura del torniquete
            _ = Task.Run(async () =>
            {
                try
                {
                    EnqueuePendingCheckin(record);
                    await FlushPendingCheckinsAsync();
                }
                catch { }
            });

            return record.opId;
        }

        public async Task<bool> UploadCheckinAsync(string memberId, string memberName, string gymId, string method)
        {
            if (string.IsNullOrWhiteSpace(memberId)) return false;
            PendingCloudOp record = CreateCheckinOp(memberId, memberName, gymId, method, null);
            await Task.Run(async () =>
            {
                EnqueuePendingCheckin(record);
                await FlushPendingCheckinsAsync();
            });
            return !IsCheckinStillPending(record.opId);
        }

        public async Task FlushPendingCheckinsAsync()
        {
            await checkinFlushLock.WaitAsync();
            try
            {
                List<PendingCloudOp> queue = LoadPendingCheckins();
                if (queue.Count == 0) return;

                HashSet<string> confirmedIds = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (PendingCloudOp op in queue)
                {
                    if (op == null || string.IsNullOrWhiteSpace(op.opId) || string.IsNullOrWhiteSpace(op.member_id))
                    {
                        if (!string.IsNullOrWhiteSpace(op?.opId)) confirmedIds.Add(op.opId);
                        continue;
                    }
                    bool ok = false;
                    try
                    {
                        ok = await TryInsertCheckinAsync(
                            op.opId,
                            op.member_id,
                            op.member_name,
                            op.gym_id,
                            op.method,
                            op.created_at
                        );
                    }
                    catch
                    {
                        ok = false;
                    }
                    if (ok)
                    {
                        confirmedIds.Add(op.opId);
                    }
                }

                if (confirmedIds.Count > 0)
                {
                    RemoveConfirmedCheckins(confirmedIds);
                }
            }
            finally
            {
                checkinFlushLock.Release();
            }
        }

        public async Task FlushPendingOpsAsync()
        {
            await FlushPendingCheckinsAsync();

            List<PendingCloudOp> queue = LoadPendingOps();
            if (queue.Count == 0) return;
            List<PendingCloudOp> remaining = new List<PendingCloudOp>();

            foreach (PendingCloudOp op in queue)
            {
                bool ok = false;
                try
                {
                    if (op.kind == "checkin")
                    {
                        ok = await TryInsertCheckinAsync(op.opId, op.member_id, op.member_name, op.gym_id, op.method, op.created_at);
                    }
                    else if (op.kind == "fingerprint")
                    {
                        ok = await TryPatchFingerprintAsync(op.member_id, op.gym_id, op.fingerprint_template);
                    }
                }
                catch
                {
                    ok = false;
                }
                if (!ok) remaining.Add(op);
            }
            SavePendingOps(remaining);
        }

        private async Task<bool> TryPatchFingerprintAsync(string memberId, string gymId, string templateBase64)
        {
            string restBase = (config.supabaseUrl ?? "").Trim().TrimEnd('/') + "/rest/v1";
            string key = (config.supabaseAnonKey ?? "").Trim();
            if (string.IsNullOrWhiteSpace(restBase) || string.IsNullOrWhiteSpace(key) || string.IsNullOrWhiteSpace(memberId) || string.IsNullOrWhiteSpace(templateBase64) || templateBase64.Trim().Length <= 20)
            {
                return false;
            }
            try
            {
                var patch = new Dictionary<string, object>
                {
                    ["fingerprint_id"] = string.IsNullOrWhiteSpace(memberId) ? "" : memberId.Trim(),
                    ["fingerprint_template"] = templateBase64 ?? "",
                    ["updated_at"] = DateTime.UtcNow.ToString("o")
                };
                string payload = JsonSerializer.Serialize(patch);
                string url = restBase + "/members?id=eq." + Uri.EscapeDataString(memberId) + "&gym_id=eq." + Uri.EscapeDataString(gymId);
                using HttpRequestMessage req = CreateRequest(HttpMethod.Patch, url, key, payload, "return=minimal");
                using HttpResponseMessage res = await http.SendAsync(req);
                if (!res.IsSuccessStatusCode)
                {
                    string fallbackUrl = restBase + "/members?id=eq." + Uri.EscapeDataString(memberId);
                    using HttpRequestMessage req2 = CreateRequest(HttpMethod.Patch, fallbackUrl, key, payload, "return=minimal");
                    using HttpResponseMessage res2 = await http.SendAsync(req2);
                    return res2.IsSuccessStatusCode;
                }
                return true;
            }
            catch
            {
                return false;
            }
        }

        private async Task<bool> TryInsertCheckinAsync(string uuid, string memberId, string memberName, string gymId, string method, string createdIso)
        {
            string restBase = (config.supabaseUrl ?? "").Trim().TrimEnd('/') + "/rest/v1";
            string key = (config.supabaseAnonKey ?? "").Trim();
            if (string.IsNullOrWhiteSpace(restBase) || string.IsNullOrWhiteSpace(key))
            {
                return false;
            }
            try
            {
                string validId = Guid.TryParse(uuid, out Guid g) ? g.ToString() : Guid.NewGuid().ToString();
                string resolvedGymId = string.IsNullOrWhiteSpace(gymId) ? "default" : gymId.Trim();
                string resolvedName = string.IsNullOrWhiteSpace(memberName) ? "Socio" : memberName.Trim();
                string resolvedMethod = string.IsNullOrWhiteSpace(method) ? "fingerprint" : method.Trim();
                string resolvedCreated = string.IsNullOrWhiteSpace(createdIso) ? DateTime.UtcNow.ToString("o") : createdIso.Trim();

                var rpcBody = new Dictionary<string, object>
                {
                    ["p_checkin_id"] = validId,
                    ["p_gym_id"] = resolvedGymId,
                    ["p_member_id"] = memberId,
                    ["p_member_name"] = resolvedName,
                    ["p_method"] = resolvedMethod,
                    ["p_created_at"] = resolvedCreated
                };
                string rpcPayload = JsonSerializer.Serialize(rpcBody);
                string rpcUrl = restBase + "/rpc/rpc_register_verified_checkin";
                using HttpRequestMessage rpcReq = CreateRequest(HttpMethod.Post, rpcUrl, key, rpcPayload, null);
                using HttpResponseMessage rpcRes = await http.SendAsync(rpcReq);

                bool uploadedOk = false;
                if (rpcRes.IsSuccessStatusCode)
                {
                    uploadedOk = true;
                }
                else if (rpcRes.StatusCode == HttpStatusCode.NotFound)
                {
                    var row = new Dictionary<string, object>
                    {
                        ["id"] = validId,
                        ["member_id"] = memberId,
                        ["member_name"] = resolvedName,
                        ["gym_id"] = resolvedGymId,
                        ["method"] = resolvedMethod,
                        ["created_at"] = resolvedCreated
                    };
                    string payload = JsonSerializer.Serialize(row);
                    string url = restBase + "/checkins?on_conflict=id";
                    using HttpRequestMessage req = CreateRequest(HttpMethod.Post, url, key, payload, "resolution=merge-duplicates,return=minimal");
                    using HttpResponseMessage res = await http.SendAsync(req);
                    uploadedOk = res.IsSuccessStatusCode;
                }

                if (uploadedOk)
                {
                    _ = Task.Run(async () =>
                    {
                        try
                        {
                            var bgBody = new Dictionary<string, object>
                            {
                                ["p_gym_id"] = resolvedGymId,
                                ["p_member_id"] = memberId
                            };
                            string bgPayload = JsonSerializer.Serialize(bgBody);
                            string bgUrl = restBase + "/rpc/rpc_on_member_checkin_background";
                            using HttpRequestMessage bgReq = CreateRequest(HttpMethod.Post, bgUrl, key, bgPayload, null);
                            using HttpResponseMessage bgRes = await http.SendAsync(bgReq);
                        }
                        catch { }
                    });
                }

                return uploadedOk;
            }
            catch
            {
                return false;
            }
        }

        private static HttpRequestMessage CreateRequest(HttpMethod method, string url, string key, string jsonBody, string prefer)
        {
            HttpRequestMessage req = new HttpRequestMessage(method, url);
            req.Headers.Add("apikey", key);
            req.Headers.Add("Authorization", "Bearer " + key);
            if (!string.IsNullOrEmpty(prefer)) req.Headers.Add("Prefer", prefer);
            if (jsonBody != null) req.Content = new StringContent(jsonBody, Encoding.UTF8, "application/json");
            return req;
        }

        private List<MemberCacheEntry> LoadMembersCache()
        {
            lock (syncLock)
            {
                try
                {
                    if (!File.Exists(MembersCachePath)) return new List<MemberCacheEntry>();
                    string raw = File.ReadAllText(MembersCachePath, Encoding.UTF8);
                    return JsonSerializer.Deserialize<List<MemberCacheEntry>>(raw, jsonOpts) ?? new List<MemberCacheEntry>();
                }
                catch
                {
                    return new List<MemberCacheEntry>();
                }
            }
        }

        private void SaveMembersCacheUnsafe(List<MemberCacheEntry> list)
        {
            try
            {
                File.WriteAllText(MembersCachePath, JsonSerializer.Serialize(list ?? new List<MemberCacheEntry>(), jsonOpts), Encoding.UTF8);
            }
            catch { }
        }

        private List<PendingCloudOp> LoadPendingCheckins()
        {
            lock (checkinQueueLock)
            {
                return LoadQueueFileUnsafe(PendingCheckinsPath);
            }
        }

        private bool IsCheckinStillPending(string opId)
        {
            if (string.IsNullOrWhiteSpace(opId)) return false;
            lock (checkinQueueLock)
            {
                return LoadQueueFileUnsafe(PendingCheckinsPath)
                    .Exists(x => string.Equals(x?.opId, opId, StringComparison.OrdinalIgnoreCase));
            }
        }

        private void EnqueuePendingCheckin(PendingCloudOp op)
        {
            if (op == null) return;
            lock (checkinQueueLock)
            {
                List<PendingCloudOp> q = LoadQueueFileUnsafe(PendingCheckinsPath);
                if (!q.Exists(x => string.Equals(x?.opId, op.opId, StringComparison.OrdinalIgnoreCase)))
                {
                    q.Add(op);
                    SaveQueueFileUnsafe(PendingCheckinsPath, q);
                }
            }
        }

        private void RemoveConfirmedCheckins(HashSet<string> confirmedIds)
        {
            if (confirmedIds == null || confirmedIds.Count == 0) return;
            lock (checkinQueueLock)
            {
                List<PendingCloudOp> q = LoadQueueFileUnsafe(PendingCheckinsPath);
                int before = q.Count;
                q.RemoveAll(x => x == null || string.IsNullOrWhiteSpace(x.opId) || confirmedIds.Contains(x.opId));
                if (q.Count != before)
                {
                    SaveQueueFileUnsafe(PendingCheckinsPath, q);
                }
            }
        }

        private List<PendingCloudOp> LoadQueueFileUnsafe(string path)
        {
            try
            {
                if (!File.Exists(path)) return new List<PendingCloudOp>();
                string raw = File.ReadAllText(path, Encoding.UTF8);
                return JsonSerializer.Deserialize<List<PendingCloudOp>>(raw, jsonOpts) ?? new List<PendingCloudOp>();
            }
            catch
            {
                return new List<PendingCloudOp>();
            }
        }

        private void SaveQueueFileUnsafe(string path, List<PendingCloudOp> list)
        {
            try
            {
                Directory.CreateDirectory(DataFolder);
                string json = JsonSerializer.Serialize(list ?? new List<PendingCloudOp>(), jsonOpts);
                string tmpPath = path + ".tmp";
                File.WriteAllText(tmpPath, json, Encoding.UTF8);
                File.Move(tmpPath, path, overwrite: true);
            }
            catch
            {
                try
                {
                    File.WriteAllText(path, JsonSerializer.Serialize(list ?? new List<PendingCloudOp>(), jsonOpts), Encoding.UTF8);
                }
                catch { }
            }
        }

        private List<PendingCloudOp> LoadPendingOps()
        {
            lock (syncLock)
            {
                return LoadQueueFileUnsafe(PendingOpsPath);
            }
        }

        private void EnqueueOp(PendingCloudOp op)
        {
            lock (syncLock)
            {
                List<PendingCloudOp> q = LoadQueueFileUnsafe(PendingOpsPath);
                q.Add(op);
                SaveQueueFileUnsafe(PendingOpsPath, q);
            }
        }

        private void SavePendingOps(List<PendingCloudOp> list)
        {
            lock (syncLock)
            {
                SaveQueueFileUnsafe(PendingOpsPath, list);
            }
        }

        public void StartRealtimeMembersSubscription()
        {
            if (realtimeTask != null && !realtimeTask.IsCompleted) return;
            StopRealtimeMembersSubscription();

            string supaUrl = (config.supabaseUrl ?? "").Trim().TrimEnd('/');
            string key = (config.supabaseAnonKey ?? "").Trim();
            if (string.IsNullOrWhiteSpace(supaUrl) || string.IsNullOrWhiteSpace(key))
            {
                return;
            }

            realtimeCts = new CancellationTokenSource();
            CancellationToken ct = realtimeCts.Token;
            realtimeTask = Task.Run(() => RunRealtimeMembersLoopAsync(supaUrl, key, ct), ct);
        }

        public void StopRealtimeMembersSubscription()
        {
            try
            {
                realtimeCts?.Cancel();
                realtimeCts?.Dispose();
            }
            catch { }
            realtimeCts = null;
            realtimeTask = null;
        }

        private async Task RunRealtimeMembersLoopAsync(string supaUrl, string apiKey, CancellationToken ct)
        {
            string wsBase = supaUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                ? ("wss://" + supaUrl.Substring("https://".Length))
                : supaUrl.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                    ? ("ws://" + supaUrl.Substring("http://".Length))
                    : ("wss://" + supaUrl);

            string wsUrl = wsBase + "/realtime/v1/websocket?apikey=" + Uri.EscapeDataString(apiKey) + "&vsn=1.0.0";
            byte[] recvBuf = new byte[16384];

            while (!ct.IsCancellationRequested)
            {
                ClientWebSocket ws = null;
                CancellationTokenSource hbCts = null;
                try
                {
                    ws = new ClientWebSocket();
                    ws.Options.KeepAliveInterval = TimeSpan.FromSeconds(25);
                    await ws.ConnectAsync(new Uri(wsUrl), ct);

                    var joinMsg = new
                    {
                        topic = "realtime:public:members",
                        @event = "phx_join",
                        payload = new
                        {
                            config = new
                            {
                                broadcast = new { self = false },
                                presence = new { key = "" },
                                postgres_changes = new[]
                                {
                                    new { @event = "*", schema = "public", table = "members" }
                                }
                            },
                            access_token = apiKey
                        },
                        @ref = "1"
                    };
                    byte[] joinBytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(joinMsg));
                    await ws.SendAsync(new ArraySegment<byte>(joinBytes), WebSocketMessageType.Text, true, ct);

                    hbCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    _ = Task.Run(async () =>
                    {
                        int hbRef = 2;
                        while (!hbCts.IsCancellationRequested && ws.State == WebSocketState.Open)
                        {
                            try
                            {
                                await Task.Delay(25000, hbCts.Token);
                                string hbJson = JsonSerializer.Serialize(new
                                {
                                    topic = "phoenix",
                                    @event = "heartbeat",
                                    payload = new { },
                                    @ref = "hb_" + hbRef++
                                });
                                byte[] hbBytes = Encoding.UTF8.GetBytes(hbJson);
                                await ws.SendAsync(new ArraySegment<byte>(hbBytes), WebSocketMessageType.Text, true, hbCts.Token);
                            }
                            catch
                            {
                                break;
                            }
                        }
                    }, hbCts.Token);

                    using MemoryStream msgStream = new MemoryStream();
                    while (!ct.IsCancellationRequested && ws.State == WebSocketState.Open)
                    {
                        WebSocketReceiveResult result = await ws.ReceiveAsync(new ArraySegment<byte>(recvBuf), ct);
                        if (result.MessageType == WebSocketMessageType.Close)
                        {
                            break;
                        }
                        if (result.Count > 0)
                        {
                            msgStream.Write(recvBuf, 0, result.Count);
                        }
                        if (!result.EndOfMessage) continue;

                        string text = Encoding.UTF8.GetString(msgStream.ToArray());
                        msgStream.SetLength(0);
                        if (string.IsNullOrWhiteSpace(text)) continue;

                        try
                        {
                            using JsonDocument doc = JsonDocument.Parse(text);
                            JsonElement root = doc.RootElement;
                            string evtName = root.TryGetProperty("event", out JsonElement eEl) ? (eEl.GetString() ?? "") : "";
                            if (string.Equals(evtName, "postgres_changes", StringComparison.OrdinalIgnoreCase))
                            {
                                DateTime now = DateTime.UtcNow;
                                if ((now - lastRealtimeTriggerUtc).TotalMilliseconds >= 350)
                                {
                                    lastRealtimeTriggerUtc = now;
                                    MembersRealtimeChanged?.Invoke(this, EventArgs.Empty);
                                }
                            }
                        }
                        catch { }
                    }
                }
                catch
                {
                    // Reintento silencioso tras desconexión de Realtime
                }
                finally
                {
                    try { hbCts?.Cancel(); hbCts?.Dispose(); } catch { }
                    try { ws?.Dispose(); } catch { }
                }

                if (!ct.IsCancellationRequested)
                {
                    try { await Task.Delay(5000, ct); } catch { break; }
                }
            }
        }

        public void Dispose()
        {
            StopRealtimeMembersSubscription();
            try { http?.Dispose(); } catch { }
            try { checkinFlushLock?.Dispose(); } catch { }
        }
    }
}
