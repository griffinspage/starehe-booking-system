export const dynamic = 'force-dynamic';

// app/api/master-list/students/route.js
// POST { masterListId, rows } — replaces the student list of a master list.
//
// rows are objects keyed by column key (see utils/masterListColumns). The
// column layout is read from master_lists.column_config (saved just before
// this call), so only columns the patron kept are stored:
//   - standard columns → their own DB columns
//   - custom columns   → master_list_students.extra
//
// Safety:
//   - new rows are inserted BEFORE the old ones are deleted, so a failed
//     save never leaves the list empty
//   - approver flags are carried over to the same admission number, so
//     re-saving the list doesn't silently clear them

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  ATTENDANCE_OPTIONS,
  BUILTIN_COLUMNS,
  MAX_CELL_LENGTH,
  isAttendanceKey,
  normalizeColumns,
  rowHasContent,
} from '@/utils/masterListColumns';

const MAX_ROWS = 1000;
const FLAG_FIELDS = ['flag_type', 'flag_comment', 'flagged_by', 'flagged_by_role', 'flagged_at'];

function clean(value) {
  if (value === null || value === undefined) return '';
  return String(value).trim().slice(0, MAX_CELL_LENGTH);
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

export async function POST(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'You must be logged in.' }, { status: 401 });
    }

    const { masterListId, rows } = await request.json();

    if (!masterListId || !Array.isArray(rows)) {
      return NextResponse.json({ error: 'masterListId and rows[] are required.' }, { status: 400 });
    }
    if (rows.length > MAX_ROWS) {
      return NextResponse.json({ error: `A master list can hold at most ${MAX_ROWS} rows.` }, { status: 400 });
    }

    // RLS limits this to the patron's own master lists.
    const { data: masterList } = await supabase
      .from('master_lists')
      .select('id, column_config')
      .eq('id', masterListId)
      .maybeSingle();

    if (!masterList) {
      return NextResponse.json({ error: 'Master list not found.' }, { status: 404 });
    }

    const columns = normalizeColumns(masterList.column_config);
    const keys = new Set(columns.map((c) => c.key));
    const labelOf = (key) => columns.find((c) => c.key === key)?.label || key;

    // Keep rows with real content; remember their position for error messages.
    const filled = rows
      .map((row, index) => ({ row: row || {}, position: index + 1 }))
      .filter(({ row }) => rowHasContent(row, columns));

    const incomplete = filled
      .filter(({ row }) => !clean(row.admission_number) || !clean(row.student_name))
      .map(({ position }) => position);

    if (incomplete.length > 0) {
      return NextResponse.json(
        {
          error:
            `Row${incomplete.length > 1 ? 's' : ''} ${incomplete.slice(0, 10).join(', ')}` +
            `${incomplete.length > 10 ? '…' : ''}: fill in both ` +
            `${labelOf('admission_number')} and ${labelOf('student_name')}.`,
        },
        { status: 400 }
      );
    }

    // Existing rows (to delete afterwards) and their flags (to carry over).
    const { data: existing, error: existingError } = await supabase
      .from('master_list_students')
      .select(['id', 'admission_number', ...FLAG_FIELDS].join(', '))
      .eq('master_list_id', masterListId);

    if (existingError) throw existingError;

    const flagsByAdmission = new Map();
    for (const s of existing || []) {
      if (s.flag_type && s.admission_number) {
        flagsByAdmission.set(s.admission_number.trim().toLowerCase(), s);
      }
    }

    const studentRows = filled.map(({ row }, i) => {
      const record = { master_list_id: masterListId, row_number: i + 1, extra: {} };

      for (const { key } of BUILTIN_COLUMNS) {
        if (isAttendanceKey(key)) continue;
        record[key] = keys.has(key) ? clean(row[key]) || null : null;
      }

      const attendance = clean(row.attendance_status);
      record.attendance_status =
        keys.has('attendance_status') && ATTENDANCE_OPTIONS.includes(attendance) ? attendance : 'expected';

      for (const col of columns) {
        if (col.builtin) continue;
        const value = clean(row[col.key]);
        if (value) record.extra[col.key] = value;
      }

      const flag = flagsByAdmission.get(record.admission_number.toLowerCase());
      if (flag) {
        for (const f of FLAG_FIELDS) record[f] = flag[f];
      }

      return record;
    });

    let insertedIds = [];
    if (studentRows.length > 0) {
      const { data: inserted, error: insertError } = await supabase
        .from('master_list_students')
        .insert(studentRows)
        .select('id');
      if (insertError) throw insertError;
      insertedIds = (inserted || []).map((r) => r.id);
    }

    const oldIds = (existing || []).map((s) => s.id);
    for (const ids of chunk(oldIds, 100)) {
      const { error: deleteError } = await supabase.from('master_list_students').delete().in('id', ids);
      if (deleteError) {
        // Roll back the new copy so the list isn't duplicated.
        for (const newIds of chunk(insertedIds, 100)) {
          await supabase.from('master_list_students').delete().in('id', newIds);
        }
        throw deleteError;
      }
    }

    return NextResponse.json({ savedRows: studentRows.length }, { status: 200 });
  } catch (error) {
    console.error('Master list students save error:', error);
    return NextResponse.json({ error: 'Could not save the student list.' }, { status: 500 });
  }
}
