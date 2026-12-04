const DEFAULT_TTL_MS = 2 * 60 * 1000;
const processedKeys = new Map();

function pruneExpired(now) {
  for (const [key, entry] of processedKeys.entries()) {
    if (entry.expiresAt <= now) {
      processedKeys.delete(key);
    }
  }
}

/**
 * Prevents accidental duplicate submissions (double clicks / retries)
 * when the client sends `Idempotency-Key` header or `requestId` in body.
 */
export function getIdempotencyKey(req) {
  const headerKey = req.get('Idempotency-Key') || req.get('X-Idempotency-Key');
  const bodyKey = req.body && typeof req.body.requestId === 'string' ? req.body.requestId : '';
  const raw = (headerKey || bodyKey || '').trim();
  if (!raw) return null;
  return `${req.method}:${req.baseUrl}${req.path}:${raw}`;
}

export function checkIdempotency(req) {
  const scopedKey = getIdempotencyKey(req);
  if (!scopedKey) return null;

  const now = Date.now();
  pruneExpired(now);

  const cached = processedKeys.get(scopedKey);
  if (cached && cached.expiresAt > now) {
    return cached;
  }
  return null;
}

export function saveIdempotency(req, statusCode, payload, ttlMs = DEFAULT_TTL_MS) {
  const scopedKey = getIdempotencyKey(req);
  if (!scopedKey) return;

  processedKeys.set(scopedKey, {
    statusCode,
    payload,
    expiresAt: Date.now() + ttlMs,
  });
}
