using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace JsoRecepcion
{
    public class SupabaseResult<T>
    {
        public bool Ok { get; set; }
        public T Data { get; set; }
        public string Error { get; set; }
        public bool IsNetworkError { get; set; }
    }

    public class SupabaseClient
    {
        private readonly HttpClient http;
        private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };
        private AppConfig config;

        public SupabaseClient(AppConfig cfg)
        {
            config = cfg ?? new AppConfig();
            http = new HttpClient();
            http.Timeout = TimeSpan.FromSeconds(12);
        }

        public void UpdateConfig(AppConfig cfg)
        {
            config = cfg ?? new AppConfig();
        }

        private string BaseRestUrl
        {
            get
            {
                string raw = (config != null ? config.supabaseUrl : "") ?? "";
                return raw.Trim().TrimEnd('/') + "/rest/v1";
            }
        }

        private string ApiKey
        {
            get { return ((config != null ? config.supabaseAnonKey : "") ?? "").Trim(); }
        }

        private HttpRequestMessage CreateRequest(HttpMethod method, string relativeUrl, object bodyObj, string preferHeader)
        {
            HttpRequestMessage req = new HttpRequestMessage(method, BaseRestUrl + relativeUrl);
            string key = ApiKey;
            if (!string.IsNullOrEmpty(key))
            {
                req.Headers.Add("apikey", key);
                req.Headers.Add("Authorization", "Bearer " + key);
            }
            if (!string.IsNullOrEmpty(preferHeader))
            {
                req.Headers.Add("Prefer", preferHeader);
            }
            if (bodyObj != null)
            {
                string payload = bodyObj is string ? (string)bodyObj : json.Serialize(bodyObj);
                req.Content = new StringContent(payload, Encoding.UTF8, "application/json");
            }
            return req;
        }

        public async Task<SupabaseResult<GymInfo>> ResolveGymBySlugOrIdAsync(string slugOrId)
        {
            string clean = (slugOrId ?? "").Trim();
            if (string.IsNullOrEmpty(clean))
            {
                return new SupabaseResult<GymInfo> { Ok = false, Error = "Ingresa el slug o gym_id del gimnasio." };
            }
            try
            {
                string esc = Uri.EscapeDataString(clean);
                string url = "/gyms?select=gym_id,slug,nombre_gym&or=(slug.eq." + esc + ",gym_id.eq." + esc + ")&limit=1";
                using (HttpRequestMessage req = CreateRequest(HttpMethod.Get, url, null, null))
                using (HttpResponseMessage res = await http.SendAsync(req))
                {
                    string body = await res.Content.ReadAsStringAsync();
                    if (!res.IsSuccessStatusCode)
                    {
                        return new SupabaseResult<GymInfo> { Ok = false, Error = "Supabase (" + (int)res.StatusCode + "): " + body };
                    }
                    List<GymInfo> rows = json.Deserialize<List<GymInfo>>(body);
                    if (rows != null && rows.Count > 0)
                    {
                        return new SupabaseResult<GymInfo> { Ok = true, Data = rows[0] };
                    }
                    return new SupabaseResult<GymInfo> { Ok = false, Error = "No se encontró el gimnasio '" + clean + "'." };
                }
            }
            catch (Exception ex)
            {
                return new SupabaseResult<GymInfo> { Ok = false, IsNetworkError = true, Error = ex.Message };
            }
        }

        public async Task<SupabaseResult<List<MemberRecord>>> FetchMembersAsync(string gymId)
        {
            string scope = string.IsNullOrWhiteSpace(gymId) ? "default" : gymId.Trim();
            try
            {
                string cols = "id,name,phone,pin,plan,status,gym_id,branch,email,emergency_contact,notes,expiry_date,streak,last_checkin,photo_url,fingerprint_template,created_at,updated_at";
                string url = "/members?select=" + cols + "&gym_id=eq." + Uri.EscapeDataString(scope) + "&order=name.asc&limit=5000";
                using (HttpRequestMessage req = CreateRequest(HttpMethod.Get, url, null, null))
                using (HttpResponseMessage res = await http.SendAsync(req))
                {
                    string body = await res.Content.ReadAsStringAsync();
                    if (!res.IsSuccessStatusCode)
                    {
                        return new SupabaseResult<List<MemberRecord>>
                        {
                            Ok = false,
                            Error = "Supabase (" + (int)res.StatusCode + "): " + body
                        };
                    }
                    List<MemberRecord> list = json.Deserialize<List<MemberRecord>>(body) ?? new List<MemberRecord>();
                    if (list.Count == 0 && scope == "default")
                    {
                        string legacyUrl = "/members?select=" + cols + "&order=name.asc&limit=5000";
                        using (HttpRequestMessage req2 = CreateRequest(HttpMethod.Get, legacyUrl, null, null))
                        using (HttpResponseMessage res2 = await http.SendAsync(req2))
                        {
                            if (res2.IsSuccessStatusCode)
                            {
                                string body2 = await res2.Content.ReadAsStringAsync();
                                list = json.Deserialize<List<MemberRecord>>(body2) ?? new List<MemberRecord>();
                            }
                        }
                    }
                    return new SupabaseResult<List<MemberRecord>> { Ok = true, Data = list };
                }
            }
            catch (Exception ex)
            {
                return new SupabaseResult<List<MemberRecord>> { Ok = false, IsNetworkError = true, Error = ex.Message };
            }
        }

        public async Task<SupabaseResult<bool>> SaveMemberFingerprintAsync(string memberId, string gymId, string templateBase64)
        {
            if (string.IsNullOrWhiteSpace(memberId))
            {
                return new SupabaseResult<bool> { Ok = false, Error = "ID de socio vacío." };
            }
            string scope = string.IsNullOrWhiteSpace(gymId) ? "default" : gymId.Trim();
            try
            {
                Dictionary<string, object> patch = new Dictionary<string, object>();
                patch["fingerprint_template"] = templateBase64 ?? "";
                patch["updated_at"] = DateTime.UtcNow.ToString("o");

                string url = "/members?id=eq." + Uri.EscapeDataString(memberId) + "&gym_id=eq." + Uri.EscapeDataString(scope);
                using (HttpRequestMessage req = CreateRequest(new HttpMethod("PATCH"), url, patch, "return=representation"))
                using (HttpResponseMessage res = await http.SendAsync(req))
                {
                    string body = await res.Content.ReadAsStringAsync();
                    if (!res.IsSuccessStatusCode)
                    {
                        return new SupabaseResult<bool> { Ok = false, Error = "Supabase (" + (int)res.StatusCode + "): " + body };
                    }
                    List<Dictionary<string, object>> updated = json.Deserialize<List<Dictionary<string, object>>>(body);
                    if (updated != null && updated.Count > 0)
                    {
                        return new SupabaseResult<bool> { Ok = true, Data = true };
                    }
                    string fallbackUrl = "/members?id=eq." + Uri.EscapeDataString(memberId);
                    using (HttpRequestMessage req2 = CreateRequest(new HttpMethod("PATCH"), fallbackUrl, patch, "return=minimal"))
                    using (HttpResponseMessage res2 = await http.SendAsync(req2))
                    {
                        if (!res2.IsSuccessStatusCode)
                        {
                            string b2 = await res2.Content.ReadAsStringAsync();
                            return new SupabaseResult<bool> { Ok = false, Error = "Supabase (" + (int)res2.StatusCode + "): " + b2 };
                        }
                        return new SupabaseResult<bool> { Ok = true, Data = true };
                    }
                }
            }
            catch (Exception ex)
            {
                return new SupabaseResult<bool> { Ok = false, IsNetworkError = true, Error = ex.Message };
            }
        }

        public async Task<SupabaseResult<bool>> UpsertMemberAsync(MemberRecord m)
        {
            if (m == null || string.IsNullOrWhiteSpace(m.id))
            {
                return new SupabaseResult<bool> { Ok = false, Error = "Datos de socio incompletos." };
            }
            try
            {
                Dictionary<string, object> row = new Dictionary<string, object>();
                row["id"] = m.id;
                row["name"] = string.IsNullOrWhiteSpace(m.name) ? "Socio" : m.name.Trim();
                row["phone"] = m.phone ?? "";
                row["pin"] = string.IsNullOrWhiteSpace(m.pin) ? "1234" : m.pin;
                row["plan"] = string.IsNullOrWhiteSpace(m.plan) ? "Mensualidad" : m.plan;
                row["status"] = string.IsNullOrWhiteSpace(m.status) ? "active" : m.status;
                row["gym_id"] = string.IsNullOrWhiteSpace(m.gym_id) ? "default" : m.gym_id;
                row["branch"] = m.branch ?? "J$O Centro";
                row["email"] = m.email ?? "";
                row["emergency_contact"] = m.emergency_contact ?? "";
                row["notes"] = m.notes ?? "";
                row["expiry_date"] = string.IsNullOrWhiteSpace(m.expiry_date) ? null : m.expiry_date;
                row["streak"] = m.streak;
                row["last_checkin"] = string.IsNullOrWhiteSpace(m.last_checkin) ? null : m.last_checkin;
                row["photo_url"] = m.photo_url ?? "";
                row["fingerprint_template"] = m.fingerprint_template ?? "";
                row["created_at"] = string.IsNullOrWhiteSpace(m.created_at) ? DateTime.UtcNow.ToString("o") : m.created_at;
                row["updated_at"] = DateTime.UtcNow.ToString("o");

                using (HttpRequestMessage req = CreateRequest(HttpMethod.Post, "/members?on_conflict=id", row, "resolution=merge-duplicates,return=minimal"))
                using (HttpResponseMessage res = await http.SendAsync(req))
                {
                    if (!res.IsSuccessStatusCode)
                    {
                        string body = await res.Content.ReadAsStringAsync();
                        return new SupabaseResult<bool> { Ok = false, Error = "Supabase (" + (int)res.StatusCode + "): " + body };
                    }
                    return new SupabaseResult<bool> { Ok = true, Data = true };
                }
            }
            catch (Exception ex)
            {
                return new SupabaseResult<bool> { Ok = false, IsNetworkError = true, Error = ex.Message };
            }
        }

        public async Task<SupabaseResult<bool>> InsertCheckinAsync(CheckinRecord checkin, MemberRecord member)
        {
            if (checkin == null) return new SupabaseResult<bool> { Ok = false };
            try
            {
                Guid parsedGuid;
                string validId = Guid.TryParse(checkin.id, out parsedGuid) ? parsedGuid.ToString() : Guid.NewGuid().ToString();
                Dictionary<string, object> row = new Dictionary<string, object>();
                row["id"] = validId;
                row["member_id"] = checkin.member_id;
                row["member_name"] = string.IsNullOrWhiteSpace(checkin.member_name) ? "Socio" : checkin.member_name;
                row["gym_id"] = string.IsNullOrWhiteSpace(checkin.gym_id) ? "default" : checkin.gym_id;
                row["method"] = string.IsNullOrWhiteSpace(checkin.method) ? "fingerprint" : checkin.method;
                row["created_at"] = string.IsNullOrWhiteSpace(checkin.created_at) ? DateTime.UtcNow.ToString("o") : checkin.created_at;

                using (HttpRequestMessage req = CreateRequest(HttpMethod.Post, "/checkins", row, "return=minimal"))
                using (HttpResponseMessage res = await http.SendAsync(req))
                {
                    if (!res.IsSuccessStatusCode)
                    {
                        string body = await res.Content.ReadAsStringAsync();
                        return new SupabaseResult<bool> { Ok = false, Error = "Supabase (" + (int)res.StatusCode + "): " + body };
                    }
                }

                if (member != null && !string.IsNullOrWhiteSpace(member.id))
                {
                    Dictionary<string, object> memberPatch = new Dictionary<string, object>();
                    memberPatch["last_checkin"] = row["created_at"];
                    memberPatch["streak"] = member.streak;
                    memberPatch["updated_at"] = DateTime.UtcNow.ToString("o");
                    string patchUrl = "/members?id=eq." + Uri.EscapeDataString(member.id) + "&gym_id=eq." + Uri.EscapeDataString(string.IsNullOrWhiteSpace(member.gym_id) ? checkin.gym_id : member.gym_id);
                    using (HttpRequestMessage patchReq = CreateRequest(new HttpMethod("PATCH"), patchUrl, memberPatch, "return=minimal"))
                    using (HttpResponseMessage patchRes = await http.SendAsync(patchReq))
                    {
                        // best effort streak update
                    }
                }
                return new SupabaseResult<bool> { Ok = true, Data = true };
            }
            catch (Exception ex)
            {
                return new SupabaseResult<bool> { Ok = false, IsNetworkError = true, Error = ex.Message };
            }
        }

        public async Task<SupabaseResult<bool>> UpsertMovementAsync(CashMovement mv)
        {
            if (mv == null) return new SupabaseResult<bool> { Ok = false };
            try
            {
                Dictionary<string, object> row = new Dictionary<string, object>();
                row["id"] = mv.id;
                row["gym_id"] = string.IsNullOrWhiteSpace(mv.gym_id) ? "default" : mv.gym_id;
                row["tipo"] = mv.tipo;
                row["origen"] = mv.origen ?? "Mostrador";
                row["concepto"] = mv.concepto;
                row["metodo"] = mv.metodo ?? "Efectivo";
                row["monto_mxn"] = mv.monto_mxn;
                row["turno"] = mv.turno ?? "Matutino";
                row["operador"] = mv.operador ?? "Recepción";
                row["fecha"] = mv.fecha;
                row["hora"] = mv.hora;
                row["anulada"] = false;
                row["created_at"] = mv.created_at;

                using (HttpRequestMessage req = CreateRequest(HttpMethod.Post, "/movements?on_conflict=gym_id,id", row, "resolution=merge-duplicates,return=minimal"))
                using (HttpResponseMessage res = await http.SendAsync(req))
                {
                    if (!res.IsSuccessStatusCode)
                    {
                        string body = await res.Content.ReadAsStringAsync();
                        return new SupabaseResult<bool> { Ok = false, Error = "Supabase (" + (int)res.StatusCode + "): " + body };
                    }
                    return new SupabaseResult<bool> { Ok = true, Data = true };
                }
            }
            catch (Exception ex)
            {
                return new SupabaseResult<bool> { Ok = false, IsNetworkError = true, Error = ex.Message };
            }
        }

        public async Task<SupabaseResult<bool>> UpsertShiftCutAsync(CashShiftCut cut)
        {
            if (cut == null) return new SupabaseResult<bool> { Ok = false };
            try
            {
                using (HttpRequestMessage req = CreateRequest(HttpMethod.Post, "/shifts?on_conflict=gym_id,id", cut, "resolution=merge-duplicates,return=minimal"))
                using (HttpResponseMessage res = await http.SendAsync(req))
                {
                    if (!res.IsSuccessStatusCode)
                    {
                        string body = await res.Content.ReadAsStringAsync();
                        return new SupabaseResult<bool> { Ok = false, Error = "Supabase (" + (int)res.StatusCode + "): " + body };
                    }
                    return new SupabaseResult<bool> { Ok = true, Data = true };
                }
            }
            catch (Exception ex)
            {
                return new SupabaseResult<bool> { Ok = false, IsNetworkError = true, Error = ex.Message };
            }
        }
    }
}
