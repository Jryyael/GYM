using System;
using System.Collections.Generic;

namespace JsoRecepcion
{
    public class AppConfig
    {
        public string appUrl { get; set; } = "https://gym-tau-puce.vercel.app/admin";
        public string supabaseUrl { get; set; } = "https://nfuaycfauiozemhqbnhp.supabase.co";
        public string supabaseAnonKey { get; set; } = "sb_publishable_Pq2IMmkKtizi2PTqLveGEg_Jp6F9hTF";
        public string gymId { get; set; } = "default";
        public string comPort { get; set; } = "AUTO";
        public int baudRate { get; set; } = 9600;
        public int pulseMs { get; set; } = 350;
        public string serialCommand { get; set; } = "OPEN";
        public string paperWidth { get; set; } = "58mm";
        public string defaultPrinter { get; set; } = "";
        public int syncIntervalSeconds { get; set; } = 10;
        public string TurnstileMode { get; set; } = "serial";
        public string TurnstileIp { get; set; } = "";
        public int TurnstileIpPort { get; set; } = 80;
        public string TurnstileApiKey { get; set; } = "";
    }

    public class MemberFingerprintEntry
    {
        public string id { get; set; } = "";
        public string member_id { get; set; } = "";
        public string fingerprint_id { get; set; } = "";
        public string fingerprint_template { get; set; } = "";
        public string finger_label { get; set; } = "";
        public string updated_at { get; set; } = "";
    }

    public class MemberCacheEntry
    {
        public string id { get; set; } = "";
        public string name { get; set; } = "Socio";
        public string phone { get; set; } = "";
        public string gym_id { get; set; } = "default";
        public string status { get; set; } = "active";
        public string plan { get; set; } = "Mensualidad";
        public string expiry_date { get; set; }
        public string expires_at { get; set; } = "";
        public int streak { get; set; }
        public int best_streak { get; set; }
        public string last_checkin { get; set; } = "";
        public string photo_url { get; set; } = "";
        public string fingerprint_id { get; set; } = "";
        public string fingerprint_template { get; set; } = "";
        public string fingerprint_template_alt { get; set; } = "";
        public List<MemberFingerprintEntry> fingerprint_templates { get; set; } = new List<MemberFingerprintEntry>();
        public string updated_at { get; set; }
    }

    public class PendingCloudOp
    {
        public string opId { get; set; } = Guid.NewGuid().ToString();
        public string kind { get; set; } = ""; // "checkin" | "fingerprint"
        public string gym_id { get; set; } = "default";
        public string member_id { get; set; } = "";
        public string member_name { get; set; } = "";
        public string method { get; set; } = "fingerprint";
        public string fingerprint_template { get; set; } = "";
        public string created_at { get; set; } = DateTime.UtcNow.ToString("o");
    }

    public class SerialPulseResult
    {
        public bool Ok { get; set; }
        public string PortName { get; set; } = "";
        public string Message { get; set; } = "";
    }
}
