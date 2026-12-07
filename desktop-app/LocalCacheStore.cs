using System;
using System.Collections.Generic;
using System.IO;
using System.Web.Script.Serialization;

namespace JsoRecepcion
{
    public class LocalCacheStore
    {
        private readonly object syncLock = new object();
        private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024 };

        public string AppDataFolder { get; private set; }
        public string ConfigPath { get; private set; }
        public string MembersCachePath { get; private set; }
        public string CheckinsCachePath { get; private set; }
        public string MovementsCachePath { get; private set; }
        public string ShiftsCachePath { get; private set; }
        public string PendingQueuePath { get; private set; }

        public LocalCacheStore()
        {
            string localBase = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            AppDataFolder = Path.Combine(localBase, "JSO-Recepcion");
            Directory.CreateDirectory(AppDataFolder);

            string localConfig = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "appsettings.json");
            string userConfig = Path.Combine(AppDataFolder, "appsettings.json");
            ConfigPath = File.Exists(userConfig) ? userConfig : localConfig;

            MembersCachePath = Path.Combine(AppDataFolder, "members-cache.json");
            CheckinsCachePath = Path.Combine(AppDataFolder, "checkins-cache.json");
            MovementsCachePath = Path.Combine(AppDataFolder, "movements-cache.json");
            ShiftsCachePath = Path.Combine(AppDataFolder, "shifts-cache.json");
            PendingQueuePath = Path.Combine(AppDataFolder, "pending-queue.json");
        }

        public AppConfig LoadConfig()
        {
            lock (syncLock)
            {
                try
                {
                    string userConfig = Path.Combine(AppDataFolder, "appsettings.json");
                    string baseConfig = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "appsettings.json");
                    string pathToRead = File.Exists(userConfig) ? userConfig : baseConfig;
                    if (File.Exists(pathToRead))
                    {
                        string raw = File.ReadAllText(pathToRead);
                        AppConfig cfg = json.Deserialize<AppConfig>(raw);
                        if (cfg != null)
                        {
                            if (string.IsNullOrWhiteSpace(cfg.gymId)) cfg.gymId = "default";
                            if (string.IsNullOrWhiteSpace(cfg.comPort)) cfg.comPort = "COM5";
                            if (cfg.baudRate <= 0) cfg.baudRate = 9600;
                            if (cfg.pulseMs <= 0) cfg.pulseMs = 350;
                            if (cfg.syncIntervalSeconds <= 0) cfg.syncIntervalSeconds = 10;
                            return cfg;
                        }
                    }
                }
                catch { }
                return new AppConfig();
            }
        }

        public void SaveConfig(AppConfig cfg)
        {
            lock (syncLock)
            {
                string raw = json.Serialize(cfg);
                string userConfig = Path.Combine(AppDataFolder, "appsettings.json");
                File.WriteAllText(userConfig, raw);
                try
                {
                    string baseConfig = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "appsettings.json");
                    File.WriteAllText(baseConfig, raw);
                }
                catch { }
            }
        }

        public List<MemberRecord> LoadMembers()
        {
            return LoadList<MemberRecord>(MembersCachePath);
        }

        public void SaveMembers(List<MemberRecord> members)
        {
            SaveList(MembersCachePath, members);
        }

        public List<CheckinRecord> LoadCheckins()
        {
            return LoadList<CheckinRecord>(CheckinsCachePath);
        }

        public void SaveCheckins(List<CheckinRecord> checkins)
        {
            SaveList(CheckinsCachePath, checkins);
        }

        public List<CashMovement> LoadMovements()
        {
            return LoadList<CashMovement>(MovementsCachePath);
        }

        public void SaveMovements(List<CashMovement> list)
        {
            SaveList(MovementsCachePath, list);
        }

        public List<CashShiftCut> LoadShifts()
        {
            return LoadList<CashShiftCut>(ShiftsCachePath);
        }

        public void SaveShifts(List<CashShiftCut> list)
        {
            SaveList(ShiftsCachePath, list);
        }

        public List<PendingQueueItem> LoadQueue()
        {
            return LoadList<PendingQueueItem>(PendingQueuePath);
        }

        public void Enqueue(string kind, string payloadJson)
        {
            lock (syncLock)
            {
                List<PendingQueueItem> list = LoadQueue();
                PendingQueueItem item = new PendingQueueItem();
                item.opId = Guid.NewGuid().ToString();
                item.kind = kind;
                item.jsonPayload = payloadJson;
                item.createdAt = DateTime.UtcNow.ToString("o");
                list.Add(item);
                SaveList(PendingQueuePath, list);
            }
        }

        public void SaveQueue(List<PendingQueueItem> list)
        {
            SaveList(PendingQueuePath, list);
        }

        private List<T> LoadList<T>(string path)
        {
            lock (syncLock)
            {
                try
                {
                    if (!File.Exists(path)) return new List<T>();
                    string raw = File.ReadAllText(path);
                    if (string.IsNullOrWhiteSpace(raw)) return new List<T>();
                    List<T> list = json.Deserialize<List<T>>(raw);
                    return list ?? new List<T>();
                }
                catch
                {
                    return new List<T>();
                }
            }
        }

        private void SaveList<T>(string path, List<T> list)
        {
            lock (syncLock)
            {
                try
                {
                    File.WriteAllText(path, json.Serialize(list ?? new List<T>()));
                }
                catch { }
            }
        }
    }
}
