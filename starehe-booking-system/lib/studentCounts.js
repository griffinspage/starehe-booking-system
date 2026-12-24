// lib/studentCounts.js
// Server-only. How many students (and how many flagged) are on each of
// many master lists — in ONE database call (migration 08's
// master_list_student_counts), instead of one query per list.
//
// Before migration 08 is run it falls back to reading just the
// master_list_id / flag_type columns, so nothing breaks in the meantime.

import { fetchAll } from '@/lib/director';

const MISSING_FUNCTION = new Set(['PGRST202', '42883']);

/** @returns {Promise<Map<string, {total: number, flagged: number}>>} */
export async function studentCounts(admin, masterListIds) {
  const ids = [...new Set((masterListIds || []).filter(Boolean))];
  const counts = new Map();
  if (ids.length === 0) return counts;

  const { data, error } = await admin.rpc('master_list_student_counts', { p_ids: ids });
  if (!error) {
    for (const row of data || []) {
      counts.set(row.master_list_id, { total: Number(row.total) || 0, flagged: Number(row.flagged) || 0 });
    }
    return counts;
  }
  if (!MISSING_FUNCTION.has(error.code)) throw error;

  // Fallback (migration 08 not run yet)
  const rows = await fetchAll(() =>
    admin.from('master_list_students').select('master_list_id, flag_type').in('master_list_id', ids)
  );
  for (const s of rows) {
    const c = counts.get(s.master_list_id) || { total: 0, flagged: 0 };
    c.total += 1;
    if (s.flag_type) c.flagged += 1;
    counts.set(s.master_list_id, c);
  }
  return counts;
}
