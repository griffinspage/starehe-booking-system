// utils/time.js
// Times are stored in Postgres `time` columns as 24-hour "HH:MM[:SS]".
// The UI always shows and collects them as 12-hour clock with AM/PM.

const pad = (n) => String(n).padStart(2, '0');

/**
 * "14:05" / "14:05:00" → { hour: 2, minute: 5, period: 'PM' }, or null.
 */
export function parseTime(value) {
  if (!value || typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const minute = Number(match[2]);
  if (h > 23 || minute > 59) return null;
  return {
    hour: h % 12 === 0 ? 12 : h % 12,
    minute,
    period: h < 12 ? 'AM' : 'PM',
  };
}

/** { hour: 2, minute: 5, period: 'PM' } → "14:05" */
export function toTime24({ hour, minute = 0, period }) {
  let h = Number(hour) % 12; // 12 AM → 0, 12 PM → 12 (after +12)
  if (period === 'PM') h += 12;
  return `${pad(h)}:${pad(Number(minute) || 0)}`;
}

/** "14:05:00" → "2:05 PM". Returns `fallback` for empty/invalid values. */
export function formatTime12h(value, fallback = '—') {
  const t = parseTime(value);
  if (!t) return fallback;
  return `${t.hour}:${pad(t.minute)} ${t.period}`;
}

/** Clarifies the two 12 o'clock cases, which people often mix up. */
export function describeNoonMidnight(value) {
  const t = parseTime(value);
  if (!t || t.hour !== 12) return '';
  return t.period === 'PM' ? 'noon' : 'midnight';
}

/** "2026-12-27" → "Sat, 27 Dec 2026" (date-only strings are treated as local dates). */
export function formatDate(value, fallback = '—') {
  if (!value) return fallback;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

/** Timestamp → "18 Dec 2026, 2:30 PM" */
export function formatDateTime(value, fallback = '—') {
  if (!value) return fallback;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return fallback;
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${date}, ${formatTime12h(`${pad(d.getHours())}:${pad(d.getMinutes())}`)}`;
}

/** Whole days from today (local) until a "YYYY-MM-DD" date. Negative = past. */
export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const target = new Date(`${String(dateStr).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
}

/** "in 3 days" / "tomorrow" / "today" / "2 days ago" */
export function relativeDays(dateStr) {
  const d = daysUntil(dateStr);
  if (d === null) return '';
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  return d > 0 ? `in ${d} days` : `${Math.abs(d)} days ago`;
}

/** Duration since a timestamp: "3 hours", "2 days". */
export function timeSince(value) {
  if (!value) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [label, secs] of units) {
    const n = Math.floor(seconds / secs);
    if (n >= 1) return `${n} ${label}${n > 1 ? 's' : ''}`;
  }
  return 'less than a minute';
}
