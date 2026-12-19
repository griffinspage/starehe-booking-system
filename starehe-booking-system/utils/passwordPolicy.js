// utils/passwordPolicy.js
// One password rule for the whole system (sign-up, reset, profile change and
// admin-created accounts), used both in the browser (live checklist) and on
// the server. A password must meet EVERY rule to be accepted.

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 72; // Supabase Auth (bcrypt) limit

// Passwords that appear at the top of every breach list, plus school words.
const COMMON = [
  'password', 'passw0rd', 'qwerty', 'qwertyuiop', 'letmein', 'welcome', 'admin', 'iloveyou',
  'abc123', 'monkey', 'dragon', 'football', 'baseball', 'sunshine', 'princess', 'master',
  '123456', '1234567', '12345678', '123456789', '1234567890', '0987654321', '111111', '000000',
  'starehe', 'stareheboys', 'natulengejuu', 'kenya', 'nairobi', 'school', 'teacher', 'patron',
];

const lower = (s) => String(s || '').toLowerCase();
const strip = (s) => lower(s).replace(/[^a-z0-9]/g, '');

/** Words from the user's own details that must not appear in the password. */
function personalWords({ email, name, clubName } = {}) {
  const words = [];
  const local = lower(email).split('@')[0];
  if (local) words.push(...local.split(/[^a-z0-9]+/));
  words.push(...lower(name).split(/\s+/), ...lower(clubName).split(/\s+/));
  return [...new Set(words.map(strip).filter((w) => w.length >= 4))];
}

/**
 * Checks a password against every rule.
 * context: { email, name, clubName } — personal details to keep out of it.
 * Returns [{ id, label, ok }] in display order.
 */
export function checkPassword(password, context = {}) {
  const pw = String(password || '');
  const flat = strip(pw);
  const common = flat.length > 0 && COMMON.some((w) => flat.includes(w));
  const personal = flat.length > 0 && personalWords(context).some((w) => flat.includes(w));
  const repeated = /(.)\1\1/i.test(pw); // e.g. "aaa", "AAa", "111"
  const sequence = /(0123|1234|2345|3456|4567|5678|6789|abcd|bcde|cdef|qwer|asdf|zxcv)/i.test(pw);

  return [
    { id: 'length', label: `At least ${MIN_PASSWORD_LENGTH} characters`, ok: pw.length >= MIN_PASSWORD_LENGTH && pw.length <= MAX_PASSWORD_LENGTH },
    { id: 'case', label: 'Upper and lower case letters', ok: /[a-z]/.test(pw) && /[A-Z]/.test(pw) },
    { id: 'number', label: 'At least one number', ok: /\d/.test(pw) },
    { id: 'symbol', label: 'At least one symbol (e.g. ! @ # ?)', ok: /[^A-Za-z0-9\s]/.test(pw) },
    {
      id: 'guessable',
      label: 'Not easy to guess (no common words, your name, email or club, repeats like "aaa" or runs like "1234")',
      ok: pw.length > 0 && !common && !personal && !repeated && !sequence,
    },
  ];
}

export function isStrongPassword(password, context) {
  return checkPassword(password, context).every((r) => r.ok);
}

/** 0–4 for the strength meter (4 only when every rule passes). */
export function passwordScore(password, context) {
  const pw = String(password || '');
  if (!pw) return 0;
  const passed = checkPassword(pw, context).filter((r) => r.ok).length;
  if (passed === 5) return pw.length >= 14 ? 4 : 3;
  if (passed >= 4) return 2;
  return 1;
}

/** First unmet rule as a sentence, or null when the password is strong. */
export function passwordProblem(password, context) {
  const failed = checkPassword(password, context).find((r) => !r.ok);
  if (!failed) return null;
  if (failed.id === 'length' && String(password || '').length > MAX_PASSWORD_LENGTH) {
    return `Password can be at most ${MAX_PASSWORD_LENGTH} characters.`;
  }
  return `Password needs: ${failed.label.charAt(0).toLowerCase()}${failed.label.slice(1)}.`;
}

/** A random password that always meets the rules (for admin-created accounts). */
export function generateStrongPassword(length = 14) {
  const sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%&*?'];
  const all = sets.join('');
  const pick = (chars) => {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return chars[buf[0] % chars.length];
  };
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const chars = sets.map(pick);
    while (chars.length < length) chars.push(pick(all));
    // Fisher–Yates shuffle so the required characters aren't always first
    for (let i = chars.length - 1; i > 0; i -= 1) {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      const j = buf[0] % (i + 1);
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    const pw = chars.join('');
    if (isStrongPassword(pw)) return pw;
  }
  return 'Kp7!vRz2#mWq9x';
}
