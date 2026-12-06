export const OFFLINE_QUEUE_STORAGE_KEY = 'jso_offline_queue';
const SYNC_QUEUE_KEY = OFFLINE_QUEUE_STORAGE_KEY;
const LEGACY_SYNC_QUEUE_KEY = 'gymflow_sync_queue_v1';
const CONNECTIVITY_MODE_KEY = 'gymflow_connectivity_mode_v1';
const IDB_NAME = 'gymflow_os_db';
const IDB_VERSION = 1;

function openIdb() {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      resolve(null);
      return;
    }
    const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('syncQueue')) {
        db.createObjectStore('syncQueue', { keyPath: 'operationId' });
      }
      if (!db.objectStoreNames.contains('snapshots')) {
        db.createObjectStore('snapshots', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function mirrorStateToIndexedDB(gymId, state) {
  try {
    const db = await openIdb();
    if (!db) return;
    const tx = db.transaction('snapshots', 'readwrite');
    tx.objectStore('snapshots').put({
      key: `state:${gymId || 'gym-centro-01'}`,
      updatedAt: new Date().toISOString(),
      state,
    });
    db.close();
  } catch {
    // Non-fatal; localStorage remains primary synchronous mirror
  }
}

async function mirrorQueueToIndexedDB(queue) {
  try {
    const db = await openIdb();
    if (!db) return;
    const tx = db.transaction('syncQueue', 'readwrite');
    const store = tx.objectStore('syncQueue');
    store.clear();
    for (const item of queue) {
      store.put(item);
    }
    db.close();
  } catch {
    // Non-fatal
  }
}

export function loadConnectivityMode() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'auto';
    const raw = window.localStorage.getItem(CONNECTIVITY_MODE_KEY);
    return raw === 'offline' || raw === 'online' ? raw : 'auto';
  } catch {
    return 'auto';
  }
}

export function saveConnectivityMode(mode) {
  const clean = mode === 'offline' || mode === 'online' ? mode : 'auto';
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CONNECTIVITY_MODE_KEY, clean);
    }
  } catch {
    // ignore
  }
  return clean;
}

export function loadSyncQueue() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(SYNC_QUEUE_KEY);
    let parsed = raw ? JSON.parse(raw) : [];
    if ((!Array.isArray(parsed) || parsed.length === 0)) {
      const legacyRaw = window.localStorage.getItem(LEGACY_SYNC_QUEUE_KEY);
      if (legacyRaw) {
        const legacyParsed = JSON.parse(legacyRaw);
        if (Array.isArray(legacyParsed) && legacyParsed.length > 0) {
          parsed = legacyParsed;
          window.localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(parsed));
        }
        window.localStorage.removeItem(LEGACY_SYNC_QUEUE_KEY);
      }
    }
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSyncQueue(queue) {
  const safe = Array.isArray(queue) ? queue : [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(safe));
    }
  } catch {
    // ignore quota error
  }
  mirrorQueueToIndexedDB(safe);
  return safe;
}

export function generateSyncUuid() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function createOperationId() {
  return generateSyncUuid();
}

export function enqueueSyncOperation({
  uuid,
  operationId,
  gym_id = 'gym-centro-01',
  type,
  payload = {},
  updated_at,
}) {
  if (!type) return loadSyncQueue();
  const id = String(uuid || operationId || generateSyncUuid());
  const nowIso = updated_at || payload?.updated_at || new Date().toISOString();
  const queue = loadSyncQueue();
  if (queue.some((op) => op.operationId === id || op.uuid === id)) {
    return queue;
  }
  const next = [
    ...queue,
    {
      uuid: id,
      operationId: id,
      gym_id,
      type,
      payload: {
        ...(payload || {}),
        updated_at: payload?.updated_at || nowIso,
      },
      status: 'pending',
      createdAt: nowIso,
      updated_at: nowIso,
    },
  ];
  return saveSyncQueue(next);
}

export function removeSyncedOperations(operationIds = []) {
  const idSet = new Set(operationIds);
  const next = loadSyncQueue().filter(
    (item) => !idSet.has(item.operationId) && !idSet.has(item.uuid)
  );
  return saveSyncQueue(next);
}

export function isEffectiveOffline({
  connectivityMode = 'auto',
  navigatorOnline = true,
  serverReachable = true,
} = {}) {
  if (connectivityMode === 'offline') return true;
  if (connectivityMode === 'online') return !serverReachable;
  return !navigatorOnline || !serverReachable;
}

export async function flushSyncQueue({ gymId = 'gym-centro-01', syncBatchFn }) {
  const all = loadSyncQueue();
  const pendingForGym = all
    .filter((item) => (item.gym_id || gymId) === gymId)
    .sort((a, b) => {
      const ta = Date.parse(a.updated_at || a.payload?.updated_at || a.createdAt || 0) || 0;
      const tb = Date.parse(b.updated_at || b.payload?.updated_at || b.createdAt || 0) || 0;
      return ta - tb;
    });
  if (pendingForGym.length === 0 || typeof syncBatchFn !== 'function') {
    return { synced: 0, remaining: all.length, ok: true };
  }

  const res = await syncBatchFn({
    gym_id: gymId,
    operations: pendingForGym,
  });

  if (!res || !res.ok) {
    return { synced: 0, remaining: all.length, ok: false, error: res?.error || null };
  }

  const confirmedIds = new Set(
    (res.results || [])
      .filter(
        (r) =>
          r.status === 'applied' ||
          r.status === 'duplicate_skipped' ||
          r.status === 'conflict_stale_ignored'
      )
      .map((r) => r.operationId || r.uuid)
  );

  // Only remove confirmed/deduplicated/stale-resolved ops (never silently drop failed ones unless confirmed)
  const remaining =
    confirmedIds.size > 0
      ? all.filter((item) => !confirmedIds.has(item.operationId) && !confirmedIds.has(item.uuid))
      : all.filter((item) => !pendingForGym.some((p) => p.operationId === item.operationId));

  saveSyncQueue(remaining);
  return {
    synced: all.length - remaining.length,
    remaining: remaining.length,
    ok: true,
    response: res,
  };
}
