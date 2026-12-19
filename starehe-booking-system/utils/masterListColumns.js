// utils/masterListColumns.js
// Column model for the master list spreadsheet. Shared by the patron grid,
// the save API, the approver review screens and the PDF.
//
// A master list stores its layout in master_lists.column_config:
//   [{ key, label, builtin }]
// - builtin columns map to real master_list_students columns
// - custom columns (key "x_…") store values in master_list_students.extra
// Admission No. and Student Name are required: they identify a student for
// flagging and in the PDF, so they can be renamed but not removed.

export const BUILTIN_COLUMNS = [
  { key: 'admission_number', label: 'Admission No.', required: true },
  { key: 'student_name', label: 'Student Name', required: true },
  { key: 'class', label: 'Class' },
  { key: 'stream', label: 'Stream' },
  { key: 'phone_number', label: 'Phone Number' },
  { key: 'parent_contact', label: 'Parent Contact' },
  { key: 'remarks', label: 'Remarks' },
  { key: 'attendance_status', label: 'Attendance', type: 'attendance' },
];

export const ATTENDANCE_OPTIONS = ['expected', 'present', 'absent'];
export const MAX_COLUMNS = 15;
export const MAX_LABEL_LENGTH = 40;
export const MAX_CELL_LENGTH = 200;

const BUILTIN_BY_KEY = Object.fromEntries(BUILTIN_COLUMNS.map((c) => [c.key, c]));
const CUSTOM_KEY_RE = /^x_[a-z0-9]{4,16}$/;

export function isBuiltinKey(key) {
  return Object.prototype.hasOwnProperty.call(BUILTIN_BY_KEY, key);
}

export function isRequiredKey(key) {
  return !!BUILTIN_BY_KEY[key]?.required;
}

export function isAttendanceKey(key) {
  return key === 'attendance_status';
}

export function defaultColumns() {
  return BUILTIN_COLUMNS.map(({ key, label }) => ({ key, label, builtin: true }));
}

export function newCustomKey() {
  return `x_${Math.random().toString(36).slice(2, 10)}`;
}

function cleanLabel(label, fallback) {
  const text = String(label ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH);
  return text || fallback;
}

/**
 * Validates/repairs a stored or submitted column config:
 * drops unknown or duplicate keys, trims labels, caps the column count,
 * and guarantees the required columns are present (in front if missing).
 */
export function normalizeColumns(config) {
  if (!Array.isArray(config) || config.length === 0) return defaultColumns();

  const seen = new Set();
  const out = [];

  for (const col of config) {
    if (!col || typeof col !== 'object') continue;
    const key = String(col.key || '');
    if (seen.has(key)) continue;

    if (isBuiltinKey(key)) {
      out.push({ key, label: cleanLabel(col.label, BUILTIN_BY_KEY[key].label), builtin: true });
    } else if (CUSTOM_KEY_RE.test(key)) {
      out.push({ key, label: cleanLabel(col.label, 'New column'), builtin: false });
    } else {
      continue;
    }
    seen.add(key);
  }

  const required = BUILTIN_COLUMNS.filter((c) => c.required && !seen.has(c.key));
  const fixed = [...required.map(({ key, label }) => ({ key, label, builtin: true })), ...out];

  return fixed.slice(0, MAX_COLUMNS);
}

/** DB student row → grid row object keyed by column key. */
export function studentToRow(student) {
  const row = {};
  for (const { key } of BUILTIN_COLUMNS) {
    row[key] = student?.[key] ?? (key === 'attendance_status' ? 'expected' : '');
  }
  const extra = student?.extra && typeof student.extra === 'object' ? student.extra : {};
  for (const [key, value] of Object.entries(extra)) {
    if (CUSTOM_KEY_RE.test(key)) row[key] = value ?? '';
  }
  return row;
}

/** Display value of one cell for a student (DB row) and column. */
export function cellValue(student, key) {
  if (isBuiltinKey(key)) return student?.[key] ?? '';
  return student?.extra?.[key] ?? '';
}

// ---------------------------------------------------------------------
// Pure column-editing helpers used by the patron's column tools.
// Each returns a new array (never mutates).
// ---------------------------------------------------------------------

/** Returns an error message, or null when the label is acceptable. */
export function validateLabel(label, columns, exceptIndex = -1) {
  const text = String(label ?? '').replace(/\s+/g, ' ').trim();
  if (!text) return 'Enter a column name.';
  if (text.length > MAX_LABEL_LENGTH) return `Keep column names under ${MAX_LABEL_LENGTH} characters.`;
  const clash = columns.some(
    (c, i) => i !== exceptIndex && c.label.trim().toLowerCase() === text.toLowerCase()
  );
  if (clash) return 'Another column already has that name.';
  return null;
}

export function renameColumn(columns, index, label) {
  const text = String(label).replace(/\s+/g, ' ').trim();
  return columns.map((c, i) => (i === index ? { ...c, label: text } : c));
}

/** Inserts a new custom column to the left or right of `index`. */
export function insertColumn(columns, index, side, label) {
  const col = { key: newCustomKey(), label: String(label).replace(/\s+/g, ' ').trim(), builtin: false };
  const at = side === 'left' ? index : index + 1;
  return [...columns.slice(0, at), col, ...columns.slice(at)];
}

export function appendColumn(columns, label) {
  return insertColumn(columns, columns.length - 1, 'right', label);
}

export function removeColumn(columns, index) {
  if (isRequiredKey(columns[index]?.key)) return columns;
  return columns.filter((_, i) => i !== index);
}

export function moveColumn(columns, index, direction) {
  const target = index + direction;
  if (target < 0 || target >= columns.length) return columns;
  const next = [...columns];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** Standard columns the patron has removed (so they can be restored). */
export function removedBuiltins(columns) {
  const present = new Set(columns.map((c) => c.key));
  return BUILTIN_COLUMNS.filter((c) => !present.has(c.key));
}

/** Puts a removed standard column back near its usual position. */
export function restoreBuiltin(columns, key) {
  const def = BUILTIN_COLUMNS.find((c) => c.key === key);
  if (!def || columns.some((c) => c.key === key)) return columns;
  const order = BUILTIN_COLUMNS.map((c) => c.key);
  const myRank = order.indexOf(key);
  let at = columns.length;
  for (let i = 0; i < columns.length; i += 1) {
    const rank = order.indexOf(columns[i].key);
    if (rank > myRank) {
      at = i;
      break;
    }
  }
  const col = { key, label: def.label, builtin: true };
  return [...columns.slice(0, at), col, ...columns.slice(at)];
}

/** True if a grid row has any real content (attendance alone doesn't count). */
export function rowHasContent(row, columns) {
  return columns.some(({ key }) => {
    if (isAttendanceKey(key)) return false;
    const v = row?.[key];
    return v !== null && v !== undefined && String(v).trim().length > 0;
  });
}
