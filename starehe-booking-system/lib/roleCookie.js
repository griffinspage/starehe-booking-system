// lib/roleCookie.js
// Caches the signed-in user's role in a short-lived, signed, httpOnly cookie
// so middleware doesn't query the database on every page navigation.
//
// Value: <userId:sessionId>.<role>.<expiresAtMs>.<HMAC-SHA256 signature>
// Signed with a server-only secret, so it can't be forged or copied to
// another account. It only decides which portal pages a user may OPEN;
// every API route still checks the role live against the database, so a
// role change takes effect for data at once and for page routing within
// ROLE_TTL_MS.
// Runs in middleware (Edge runtime) → Web Crypto only.

export const ROLE_COOKIE = 'sbms_role';
export const ROLE_TTL_MS = 5 * 60 * 1000;

const encoder = new TextEncoder();
let keyPromise = null;

function secret() {
  return process.env.ROLE_COOKIE_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
}

function getKey() {
  if (!keyPromise) {
    keyPromise = crypto.subtle.importKey('raw', encoder.encode(`sbms-role:${secret()}`), { name: 'HMAC', hash: 'SHA-256' }, false, [
      'sign',
    ]);
  }
  return keyPromise;
}

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sign(payload) {
  return toHex(await crypto.subtle.sign('HMAC', await getKey(), encoder.encode(payload)));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** The cached role for userId, or null if missing / expired / forged. */
export async function readRoleCookie(value, userId) {
  if (!value || !userId || userId.includes('.') || !secret()) return null;
  const parts = value.split('.');
  if (parts.length !== 4) return null;
  const [id, role, exp, sig] = parts;
  if (id !== userId || !/^[a-z0-9_]+$/.test(role) || !(Number(exp) > Date.now())) return null;
  return safeEqual(sig, await sign(`${id}.${role}.${exp}`)) ? role : null;
}

/** Cookie value for userId/role, or null when no secret is configured. */
export async function makeRoleCookie(userId, role) {
  if (!secret() || !role || userId.includes('.')) return null;
  const payload = `${userId}.${role}.${Date.now() + ROLE_TTL_MS}`;
  return `${payload}.${await sign(payload)}`;
}
