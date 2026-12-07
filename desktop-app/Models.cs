using System;
using System.Collections.Generic;
using System.Globalization;

namespace JsoRecepcion
{
    public class AppConfig
    {
        public string supabaseUrl { get; set; }
        public string supabaseAnonKey { get; set; }
        public string gymId { get; set; }
        public string gymSlug { get; set; }
        public string gymName { get; set; }
        public string comPort { get; set; }
        public int baudRate { get; set; }
        public int pulseMs { get; set; }
        public string serialCommand { get; set; }
        public string paperWidth { get; set; }
        public string defaultPrinter { get; set; }
        public int syncIntervalSeconds { get; set; }

        public AppConfig()
        {
            supabaseUrl = "https://nfuaycfauiozemhqbnhp.supabase.co";
            supabaseAnonKey = "sb_publishable_Pq2IMmkKtizi2PTqLveGEg_Jp6F9hTF";
            gymId = "default";
            gymSlug = "";
            gymName = "J$O GYM";
            comPort = "COM5";
            baudRate = 9600;
            pulseMs = 350;
            serialCommand = "OPEN";
            paperWidth = "58mm";
            defaultPrinter = "";
            syncIntervalSeconds = 10;
        }
    }

    public class GymInfo
    {
        public string gym_id { get; set; }
        public string slug { get; set; }
        public string nombre_gym { get; set; }
    }

    public class MemberRecord
    {
        public string id { get; set; }
        public string name { get; set; }
        public string phone { get; set; }
        public string pin { get; set; }
        public string plan { get; set; }
        public string status { get; set; }
        public string gym_id { get; set; }
        public string branch { get; set; }
        public string email { get; set; }
        public string emergency_contact { get; set; }
        public string notes { get; set; }
        public string expiry_date { get; set; }
        public int streak { get; set; }
        public string last_checkin { get; set; }
        public string photo_url { get; set; }
        public string fingerprint_template { get; set; }
        public string created_at { get; set; }
        public string updated_at { get; set; }

        public MemberRecord()
        {
            id = "";
            name = "Socio";
            phone = "";
            pin = "1234";
            plan = "Mensualidad";
            status = "active";
            gym_id = "default";
            branch = "J$O Centro";
            email = "";
            emergency_contact = "";
            notes = "";
            expiry_date = "";
            streak = 0;
            last_checkin = "";
            photo_url = "";
            fingerprint_template = "";
            created_at = DateTime.UtcNow.ToString("o");
            updated_at = DateTime.UtcNow.ToString("o");
        }

        public bool HasFingerprint()
        {
            return !string.IsNullOrWhiteSpace(fingerprint_template);
        }

        public int GetDaysRemaining()
        {
            DateTime exp;
            if (!TryParseExpiry(out exp))
            {
                return IsStatusActiveOnly() ? 30 : 0;
            }
            DateTime today = DateTime.Today;
            return (int)(exp.Date - today).TotalDays;
        }

        public bool TryParseExpiry(out DateTime exp)
        {
            exp = DateTime.MinValue;
            if (string.IsNullOrWhiteSpace(expiry_date)) return false;
            string part = expiry_date.Length >= 10 ? expiry_date.Substring(0, 10) : expiry_date.Trim();
            return DateTime.TryParseExact(part, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out exp)
                || DateTime.TryParse(expiry_date, CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out exp);
        }

        public bool IsStatusActiveOnly()
        {
            string s = (status ?? "").Trim().ToLowerInvariant();
            return s != "inactive" && s != "inactivo" && s != "suspended" && s != "suspendido";
        }

        public bool IsAccessAllowed()
        {
            if (!IsStatusActiveOnly()) return false;
            DateTime exp;
            if (TryParseExpiry(out exp))
            {
                return exp.Date >= DateTime.Today;
            }
            return true;
        }

        public string GetExpiryLabel()
        {
            DateTime exp;
            if (TryParseExpiry(out exp)) return exp.ToString("yyyy-MM-dd");
            return "Sin fecha";
        }
    }

    public class CheckinRecord
    {
        public string id { get; set; }
        public string member_id { get; set; }
        public string member_name { get; set; }
        public string gym_id { get; set; }
        public string method { get; set; }
        public string created_at { get; set; }
        public bool allowed { get; set; }
        public string note { get; set; }

        public CheckinRecord()
        {
            id = Guid.NewGuid().ToString();
            member_id = "";
            member_name = "";
            gym_id = "default";
            method = "fingerprint";
            created_at = DateTime.UtcNow.ToString("o");
            allowed = true;
            note = "";
        }
    }

    public class CashMovement
    {
        public string id { get; set; }
        public string gym_id { get; set; }
        public string tipo { get; set; }
        public string origen { get; set; }
        public string concepto { get; set; }
        public string metodo { get; set; }
        public decimal monto_mxn { get; set; }
        public string turno { get; set; }
        public string operador { get; set; }
        public string fecha { get; set; }
        public string hora { get; set; }
        public string created_at { get; set; }

        public CashMovement()
        {
            id = Guid.NewGuid().ToString();
            gym_id = "default";
            tipo = "ingreso";
            origen = "Mostrador";
            concepto = "";
            metodo = "Efectivo";
            monto_mxn = 0m;
            turno = DateTime.Now.Hour < 14 ? "Matutino" : "Vespertino";
            operador = "Recepción";
            fecha = DateTime.Today.ToString("yyyy-MM-dd");
            hora = DateTime.Now.ToString("HH:mm");
            created_at = DateTime.UtcNow.ToString("o");
        }
    }

    public class CashShiftCut
    {
        public string id { get; set; }
        public string gym_id { get; set; }
        public string turno { get; set; }
        public string fecha_iso { get; set; }
        public string hora_cierre { get; set; }
        public string trabajador_nombre { get; set; }
        public decimal fondo_inicial_mxn { get; set; }
        public decimal efectivo_ingresos_mxn { get; set; }
        public decimal efectivo_egresos_mxn { get; set; }
        public decimal efectivo_esperado_mxn { get; set; }
        public decimal efectivo_contado_mxn { get; set; }
        public decimal diferencia_efectivo_mxn { get; set; }
        public decimal neto_mxn { get; set; }
        public string created_at { get; set; }
    }

    public class PendingQueueItem
    {
        public string opId { get; set; }
        public string kind { get; set; } // "checkin" | "fingerprint" | "member" | "movement" | "shift"
        public string jsonPayload { get; set; }
        public string createdAt { get; set; }
    }
}
