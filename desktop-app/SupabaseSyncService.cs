using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;

namespace JsoRecepcion
{
    public class SupabaseSyncService
    {
        private readonly object syncLock = new object();
        private readonly HttpClient http;
        private readonly JsonSerializerOptions jsonOpts = new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true,
            WriteIndented = false
        };

        private AppConfig config;
        private List<MemberCacheEntry> members = new List<MemberCacheEntry>();

        public string DataFolder { get; private set; }
        public string MembersCachePath { get; private set; }
        public string PendingOpsPath { get; private set; }
        public string ConfigPath { get; private set; }

        public SupabaseSyncService()
        {
            DataFolder = Path.Combine(Program.AppInstallRoot, "data");
            Directory.CreateDirectory(DataFolder);

            MembersCachePath = Path.Combine(DataFolder, "members_cache.json");
            PendingOpsPath = Path.Combine(DataFolder, "pending_ops.json");

            string installCfg = Path.Combine(Program.AppInstallRoot, "appsettings.json");
            string baseCfg = Path.Combine(AppContext.BaseDirectory, "appsettings.json");
            ConfigPath = File.Exists(installCfg) ? installCfg : baseCfg;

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

        public async Task<bool> SyncFromSupabaseAsync()
        {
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
                string colsWithAlt = "id,name,phone,gym_id,status,plan,expiry_date,streak,fingerprint_id,fingerprint_template,fingerprint_template_alt,updated_at";
                string colsLegacy = "id,name,phone,gym_id,status,plan,expiry_date,streak,fingerprint_id,fingerprint_template,updated_at";
                string url = restBase + "/members?select=" + colsWithAlt + "&gym_id=eq." + Uri.EscapeDataString(scope) + "&order=name.asc&limit=5000";

                using HttpRequestMessage req = CreateRequest(HttpMethod.Get, url, key, null, null);
                using HttpResponseMessage res = await http.SendAsync(req);
                HttpResponseMessage activeRes = res;
                HttpResponseMessage fallbackAltRes = null;
                if (!res.IsSuccessStatusCode)
                {
                    string legacyUrl = restBase + "/members?select=" + colsLegacy + "&gym_id=eq." + Uri.EscapeDataString(scope) + "&order=name.asc&limit=5000";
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
                if (pulled.Count == 0 && scope == "default")
                {
                    string fallbackUrl = restBase + "/members?select=" + colsLegacy + "&order=name.asc&limit=5000";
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
                    string fpUrl = restBase + "/member_fingerprints?select=" + fpCols + "&gym_id=eq." + Uri.EscapeDataString(scope) + "&limit=10000";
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

        public async Task<bool> UploadCheckinAsync(string memberId, string memberName, string gymId, string method)
        {
            string scope = string.IsNullOrWhiteSpace(gymId) ? config.gymId : gymId.Trim();
            string opId = Guid.NewGuid().ToString();
            string createdIso = DateTime.UtcNow.ToString("o");
            bool ok = await TryInsertCheckinAsync(opId, memberId, memberName, scope, method, createdIso);
            if (!ok)
            {
                EnqueueOp(new PendingCloudOp
                {
                    opId = opId,
                    kind = "checkin",
                    gym_id = scope,
                    member_id = memberId,
                    member_name = memberName ?? "Socio",
                    method = string.IsNullOrWhiteSpace(method) ? "fingerprint" : method,
                    created_at = createdIso
                });
            }
            return ok;
        }

        public async Task FlushPendingOpsAsync()
        {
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
                var row = new Dictionary<string, object>
                {
                    ["id"] = validId,
                    ["member_id"] = memberId,
                    ["member_name"] = string.IsNullOrWhiteSpace(memberName) ? "Socio" : memberName,
                    ["gym_id"] = string.IsNullOrWhiteSpace(gymId) ? "default" : gymId,
                    ["method"] = string.IsNullOrWhiteSpace(method) ? "fingerprint" : method,
                    ["created_at"] = string.IsNullOrWhiteSpace(createdIso) ? DateTime.UtcNow.ToString("o") : createdIso
                };
                string payload = JsonSerializer.Serialize(row);
                string url = restBase + "/checkins?on_conflict=id";
                using HttpRequestMessage req = CreateRequest(HttpMethod.Post, url, key, payload, "resolution=merge-duplicates,return=minimal");
                using HttpResponseMessage res = await http.SendAsync(req);
                return res.IsSuccessStatusCode;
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

        private List<PendingCloudOp> LoadPendingOps()
        {
            lock (syncLock)
            {
                try
                {
                    if (!File.Exists(PendingOpsPath)) return new List<PendingCloudOp>();
                    string raw = File.ReadAllText(PendingOpsPath, Encoding.UTF8);
                    return JsonSerializer.Deserialize<List<PendingCloudOp>>(raw, jsonOpts) ?? new List<PendingCloudOp>();
                }
                catch
                {
                    return new List<PendingCloudOp>();
                }
            }
        }

        private void EnqueueOp(PendingCloudOp op)
        {
            lock (syncLock)
            {
                List<PendingCloudOp> q = LoadPendingOps();
                q.Add(op);
                SavePendingOpsUnsafe(q);
            }
        }

        private void SavePendingOps(List<PendingCloudOp> list)
        {
            lock (syncLock)
            {
                SavePendingOpsUnsafe(list);
            }
        }

        private void SavePendingOpsUnsafe(List<PendingCloudOp> list)
        {
            try
            {
                File.WriteAllText(PendingOpsPath, JsonSerializer.Serialize(list ?? new List<PendingCloudOp>(), jsonOpts), Encoding.UTF8);
            }
            catch { }
        }
    }
}
