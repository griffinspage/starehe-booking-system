// lib/terms.js
// Validation for academic term dates (Director portal).

import { daysBetween, isValidDate } from '@/utils/periods';

const MAX_TERM_DAYS = 200;

/** Returns { value } or { error }. `others` = the other saved terms. */
export function validateTerm(input, others) {
  const name = typeof input?.name === 'string' ? input.name.trim().replace(/\s+/g, ' ') : '';
  const start = input?.startDate;
  const end = input?.endDate;

  if (!name || name.length > 60) return { error: 'Give the term a name (up to 60 characters), e.g. "Term 1 2027".' };
  if (!isValidDate(start) || !isValidDate(end)) return { error: 'Enter a valid start and end date.' };
  if (end < start) return { error: 'The end date must be on or after the start date.' };
  if (daysBetween(start, end) > MAX_TERM_DAYS) return { error: `A term can be at most ${MAX_TERM_DAYS} days long.` };

  const clash = (others || []).find((t) => t.start_date <= end && t.end_date >= start);
  if (clash) return { error: `These dates overlap "${clash.name}" (${clash.start_date} to ${clash.end_date}).` };

  const duplicate = (others || []).find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (duplicate) return { error: `A term called "${duplicate.name}" already exists.` };

  return { value: { name, start_date: start, end_date: end } };
}
