// utils/periods.js
// Calendar maths for the Director's reports, on plain "YYYY-MM-DD" strings
// (school time zone: Africa/Nairobi). Date-only values are handled in UTC
// internally so daylight-saving or server time zones can never shift a day.
// Shared by the browser (period picker) and the server (stats buckets).

export const SCHOOL_TZ = 'Africa/Nairobi';
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function toUtc(dateStr) {
  return new Date(`${dateStr}T00:00:00Z`);
}

function fromUtc(d) {
  return d.toISOString().slice(0, 10);
}

export function isValidDate(dateStr) {
  if (typeof dateStr !== 'string' || !DATE_RE.test(dateStr)) return false;
  const d = toUtc(dateStr);
  return !Number.isNaN(d.getTime()) && fromUtc(d) === dateStr;
}

/** Today's date at the school. */
export function todayAtSchool() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TZ }).format(new Date());
}

/** The school-calendar date of an ISO timestamp. */
export function schoolDateOf(timestamp) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: SCHOOL_TZ }).format(new Date(timestamp));
}

export function addDays(dateStr, n) {
  const d = toUtc(dateStr);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

export function daysBetween(from, to) {
  return Math.round((toUtc(to) - toUtc(from)) / 86400000);
}

/** Monday of the week containing dateStr. */
export function mondayOf(dateStr) {
  const day = toUtc(dateStr).getUTCDay(); // 0 = Sunday
  return addDays(dateStr, day === 0 ? -6 : 1 - day);
}

export function monthStart(dateStr) {
  return `${dateStr.slice(0, 7)}-01`;
}

export function monthEnd(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  return fromUtc(new Date(Date.UTC(y, m, 0)));
}

export function shiftMonths(dateStr, n) {
  const [y, m] = dateStr.split('-').map(Number);
  return fromUtc(new Date(Date.UTC(y, m - 1 + n, 1)));
}

export function shortDate(dateStr, withYear = false) {
  const d = toUtc(dateStr);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${withYear ? ` ${d.getUTCFullYear()}` : ''}`;
}

/**
 * The range for a period.
 *   kind 'week'  — Monday to Sunday containing anchor
 *   kind 'month' — calendar month containing anchor
 *   kind 'year'  — calendar year containing anchor
 * Returns { from, to, label, bucket } — bucket is the chart grouping.
 */
export function calendarPeriod(kind, anchor) {
  if (kind === 'week') {
    const from = mondayOf(anchor);
    const to = addDays(from, 6);
    const sameYear = from.slice(0, 4) === to.slice(0, 4);
    return { from, to, bucket: 'day', label: `${shortDate(from, !sameYear)} – ${shortDate(to, true)}` };
  }
  if (kind === 'month') {
    const from = monthStart(anchor);
    const [y, m] = from.split('-').map(Number);
    return { from, to: monthEnd(from), bucket: 'day', label: `${MONTHS_LONG[m - 1]} ${y}` };
  }
  const y = anchor.slice(0, 4);
  return { from: `${y}-01-01`, to: `${y}-12-31`, bucket: 'month', label: y };
}

/** Moves the anchor one period back (-1) or forward (+1). */
export function shiftAnchor(kind, anchor, step) {
  if (kind === 'week') return addDays(mondayOf(anchor), 7 * step);
  if (kind === 'month') return shiftMonths(anchor, step);
  return `${Number(anchor.slice(0, 4)) + step}-01-01`;
}

/** The term containing today, else the most recent past term, else the next one. */
export function pickDefaultTerm(terms, today = todayAtSchool()) {
  if (!terms?.length) return null;
  const current = terms.find((t) => t.start_date <= today && t.end_date >= today);
  if (current) return current;
  const past = terms.filter((t) => t.end_date < today).sort((a, b) => b.end_date.localeCompare(a.end_date));
  if (past.length) return past[0];
  return [...terms].sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
}

/**
 * Buckets covering [from, to].
 *   day   — one per date
 *   week  — 7-day blocks counted from `from` ("Week 1" = first 7 days of a term)
 *   month — one per calendar month
 * Each bucket: { key, label, from, to }.
 */
export function buildBuckets(from, to, bucket) {
  const out = [];
  if (bucket === 'day') {
    for (let d = from; d <= to; d = addDays(d, 1)) {
      out.push({ key: d, label: String(toUtc(d).getUTCDate()), from: d, to: d });
    }
  } else if (bucket === 'week') {
    let n = 1;
    for (let d = from; d <= to; d = addDays(d, 7), n += 1) {
      const end = addDays(d, 6) < to ? addDays(d, 6) : to;
      out.push({ key: `w${n}`, label: `Wk ${n}`, from: d, to: end });
    }
  } else {
    for (let d = monthStart(from); d <= to; d = shiftMonths(d, 1)) {
      const start = d < from ? from : d;
      const end = monthEnd(d) < to ? monthEnd(d) : to;
      out.push({ key: d.slice(0, 7), label: MONTHS[Number(d.slice(5, 7)) - 1], from: start, to: end });
    }
  }
  return out;
}
