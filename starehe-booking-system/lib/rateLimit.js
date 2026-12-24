// lib/rateLimit.js
// Server-only. A small in-memory limiter: "at most N requests per window
// from one address". It slows down scripted abuse cheaply. Each server
// instance keeps its own count, so routes that matter also check the
// database (see app/api/bookings/teacher/route.js).

const buckets = new Map();
const MAX_KEYS = 5000;

/** The caller's IP address as reported by the hosting proxy. */
export function clientIp(request) {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

/**
 * @returns {{ ok: boolean, retryAfter: number }} retryAfter in seconds
 */
export function rateLimit(key, { limit, windowMs }) {
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    buckets.set(key, entry);
  }
  entry.count += 1;

  // Keep memory bounded: drop expired entries once the map gets large.
  if (buckets.size > MAX_KEYS) {
    for (const [k, v] of buckets) if (now >= v.resetAt) buckets.delete(k);
  }

  return { ok: entry.count <= limit, retryAfter: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
}
