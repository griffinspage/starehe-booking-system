// utils/masterListTemplates.js
// Master list "form templates": the printed look of the master list
// (header, form fields, table columns and any extra sections).
// Shared by the patron page, the save API, the approver screens and the PDF.
//
// A master list stores:
//   template_key   'simple' | 'starehe_movement' | 'kmf_participants' | 'custom:<uuid>'
//   template       snapshot of the layout used (so later template edits or
//                  deletions never change a submitted list)
//   template_data  { fields: { key: text }, tables: { id: [ { colKey: text } ] } }
//
// Template field sources:
//   core details   club_name, function_name, venue, function_date,
//                  departure_time, teacher_in_charge, purpose
//   automatic      participants (students on the list who are not flagged),
//                  days (From → To, counted inclusively)
//   end_date       a "To" date typed by the patron (used for "days")
//   input          free text typed by the patron (can have a default)

import { defaultColumns, normalizeColumns } from '@/utils/masterListColumns';

export const SIMPLE_KEY = 'simple';
export const DEFAULT_TEMPLATE_KEY = 'starehe_movement';
export const CUSTOM_PREFIX = 'custom:';
export const MAX_CUSTOM_TEMPLATES = 20;
export const MAX_TEMPLATE_NAME = 60;
export const MAX_FIELD_VALUE = 120;
export const MAX_TABLE_ROWS = 20;
export const MAX_HEADER_LINES = 8;
export const MAX_FIELDS = 14;
export const MAX_SIGNOFF = 6;

export const CORE_SOURCES = [
  'club_name',
  'function_name',
  'venue',
  'function_date',
  'departure_time',
  'teacher_in_charge',
  'purpose',
];
export const AUTO_SOURCES = ['participants', 'days'];
export const FIELD_SOURCES = [...CORE_SOURCES, ...AUTO_SOURCES, 'end_date', 'input'];

/** Labels for the "this field shows…" choices when building a template. */
export const SOURCE_LABELS = {
  club_name: 'Club name',
  function_name: 'Function / event name',
  venue: 'Venue',
  function_date: 'Date of function (From)',
  end_date: 'Return date (To)',
  departure_time: 'Departure time',
  teacher_in_charge: 'Teacher in charge',
  purpose: 'Purpose',
  participants: 'Number of participants (automatic)',
  days: 'Number of days (automatic)',
  input: 'Something I type in',
};

/** Column kinds a custom template's columns can hold. */
export const COLUMN_KINDS = {
  student_name: 'Student name',
  admission_number: 'Admission / file number',
  class: 'Class',
  stream: 'Stream',
  phone_number: 'Phone number',
  parent_contact: 'Parent contact',
  remarks: 'Remarks',
  signature: 'Signature (left blank to sign)',
  other: 'Something else',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_KEY_RE = /^[a-z][a-z0-9_]{1,30}$/;

// ---------------------------------------------------------------------------
// Built-in templates
// ---------------------------------------------------------------------------

const SIMPLE = {
  key: SIMPLE_KEY,
  name: 'Simple list',
  description: 'The plain system layout, without a school header.',
  header: { kind: 'none', lines: [] },
  fields: [],
  indexLabel: '#',
  columns: defaultColumns(),
  sections: [],
};

const STAREHE_MOVEMENT = {
  key: 'starehe_movement',
  name: 'Starehe movement form',
  description: 'School header with the crest and CNS logo, club, venue, event and dates, then name, file no., house, class and signature.',
  header: {
    kind: 'crest',
    rightLogo: 'cns', // the CNS department logo, in the school's red and blue
    lines: [
      { text: "STAREHE BOYS' CENTRE AND SCHOOL", style: 'title' },
      { text: 'P. O. BOX 30178-00100 GPO', style: 'heading' },
      { text: 'TEL: +254-777761213-7', style: 'line' },
      { text: 'MOBILE: +254-727-531001', style: 'line' },
      { text: 'E-MAIL: info@stareheboyscentre.ac.ke', style: 'line' },
    ],
  },
  fields: [
    { key: 'club', label: 'CLUB / MOVEMENT / SOCIETY', source: 'club_name' },
    { key: 'venue', label: 'VENUE', source: 'venue' },
    { key: 'event', label: 'EVENT', source: 'function_name' },
    { key: 'participants', label: 'NO. OF PARTICIPANTS', source: 'participants' },
    { key: 'from', label: 'FROM', source: 'function_date' },
    { key: 'end_date', label: 'TO', source: 'end_date' },
    { key: 'days', label: 'NO. OF DAYS', source: 'days' },
  ],
  indexLabel: 'NO',
  columns: [
    { key: 'student_name', label: 'NAME', builtin: true },
    { key: 'admission_number', label: 'FILE NO', builtin: true },
    { key: 'x_house', label: 'HOUSE', builtin: false },
    { key: 'class', label: 'CLASS', builtin: true },
    { key: 'x_signature', label: 'SIGNATURE', builtin: false },
  ],
  // Printed under the student table, as on the paper form (no year)
  footerLines: ['DEPARTMENT OF OUTDOOR ACTIVITIES', 'CNS DEPARTMENT'],
  sections: [],
};

const KMF_PARTICIPANTS = {
  key: 'kmf_participants',
  name: 'Kenya Music Festival form',
  description: "Participants' data capture form: region and school details, participants with gender totals, teachers, classes and buses.",
  header: {
    kind: 'text',
    lines: [
      { text: 'REPUBLIC OF KENYA', style: 'heading', underline: true },
      { text: 'MINISTRY OF EDUCATION', style: 'heading' },
      { text: 'STATE DEPARTMENT FOR BASIC EDUCATION', style: 'heading' },
      { text: 'KENYA MUSIC FESTIVAL', style: 'heading' },
      { text: "PARTICIPANTS' DATA CAPTURE FORM", style: 'heading', underline: true },
    ],
  },
  fields: [
    { key: 'region', label: 'REGION', source: 'input', default: 'NAIROBI' },
    { key: 'county', label: 'COUNTY', source: 'input', default: 'NAIROBI' },
    { key: 'sub_county', label: 'SUB COUNTY', source: 'input', default: 'STAREHE SUB COUNTY' },
    { key: 'institution', label: 'INSTITUTION', source: 'input', default: 'STAREHE BOYS CENTRE AND SCHOOL', wide: true },
    { key: 'address', label: 'ADDRESS', source: 'input', default: 'P.O BOX 30178-00100', wide: true },
    { key: 'head_contact', label: 'HEAD OF INSTITUTION CONTACT', source: 'input', wide: true },
    { key: 'contact_person', label: 'CONTACT PERSON', source: 'teacher_in_charge' },
    { key: 'position', label: 'POSITION', source: 'input', default: 'TEACHER' },
    { key: 'tel', label: 'TEL. NO.', source: 'input', wide: true },
  ],
  tableTitle: 'NAME & INFORMATION OF PARTICIPANTS (Please do not repeat names. Write in capital letters)',
  indexLabel: '#',
  columns: [
    { key: 'student_name', label: 'NAME', builtin: true },
    { key: 'admission_number', label: 'ADM', builtin: true },
    { key: 'class', label: 'CLASS', builtin: true },
    { key: 'x_gender', label: 'GENDER (M/F)', builtin: false },
  ],
  sections: [
    { type: 'counts', genderKey: 'x_gender' },
    {
      type: 'table',
      id: 'in_charge',
      title: 'INFORMATION OF THE PERSON(S) IN-CHARGE OF THE TEAM',
      columns: [
        { key: 'name', label: 'NAME' },
        { key: 'designation', label: 'DESIGNATION' },
        { key: 'tsc', label: 'TSC NO.' },
      ],
      rows: 7,
      prefill: [{ name: '@teacher_in_charge', designation: 'TEACHER' }],
    },
    {
      type: 'table',
      id: 'classes',
      title: 'CLASSES IN WHICH THE TEAM WILL PARTICIPATE',
      indexLabel: 'S/N',
      columns: [
        { key: 'class', label: 'CLASS' },
        { key: 'date', label: 'DATE' },
        { key: 'time', label: 'TIME' },
        { key: 'hall', label: 'HALL' },
      ],
      rows: 9,
      split: 6,
    },
    {
      type: 'table',
      id: 'buses',
      title: 'INFORMATION ABOUT THE SCHOOL BUSES TO BE USED',
      indexLabel: 'S/N',
      columns: [
        { key: 'reg', label: 'BUS REG. NUMBER' },
        { key: 'driver', label: 'DRIVER(S) NAME' },
        { key: 'id_number', label: 'ID NUMBER' },
        { key: 'contact', label: 'CONTACT' },
      ],
      rows: 2,
    },
    {
      type: 'certify',
      blocks: [
        { title: 'FOR HEAD OF INSTITUTION', text: 'I certify that the information in this form is correct.', lines: ['Name', 'Sign', 'Date'] },
        { title: 'School Rubber Stamp', stamp: true },
        { title: 'Sub-county Director of Education', lines: ['Name', 'Sign', 'Date'] },
      ],
    },
  ],
};

export const BUILTIN_TEMPLATES = [STAREHE_MOVEMENT, KMF_PARTICIPANTS, SIMPLE];
const BUILTIN_BY_KEY = Object.fromEntries(BUILTIN_TEMPLATES.map((t) => [t.key, t]));

export function isBuiltinTemplateKey(key) {
  return Object.prototype.hasOwnProperty.call(BUILTIN_BY_KEY, key);
}

export function getBuiltinTemplate(key) {
  return BUILTIN_BY_KEY[key] || null;
}

export function customTemplateId(key) {
  if (typeof key !== 'string' || !key.startsWith(CUSTOM_PREFIX)) return null;
  const id = key.slice(CUSTOM_PREFIX.length);
  return UUID_RE.test(id) ? id : null;
}

export function isValidTemplateKey(key) {
  return isBuiltinTemplateKey(key) || !!customTemplateId(key);
}

/** The layout a stored master list uses (old lists without one → simple). */
export function layoutOfMasterList(masterList) {
  const snap = masterList?.template;
  if (snap && typeof snap === 'object' && snap.key) {
    // Built-ins are read from code so wording fixes reach old lists too.
    return getBuiltinTemplate(snap.key) || snap;
  }
  return getBuiltinTemplate(masterList?.template_key) || SIMPLE;
}

export function isSimpleLayout(layout) {
  return !layout || layout.key === SIMPLE_KEY;
}

// ---------------------------------------------------------------------------
// Template data (what the patron types into a template's own fields/tables)
// ---------------------------------------------------------------------------

function cleanText(value, max = MAX_FIELD_VALUE) {
  if (value === null || value === undefined) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Fields the patron fills in on this layout (not core or automatic). */
export function inputFields(layout) {
  return (layout?.fields || []).filter((f) => f.source === 'input' || f.source === 'end_date');
}

export function tableSections(layout) {
  return (layout?.sections || []).filter((s) => s.type === 'table');
}

/** Starting values when a template is picked (keeps anything already typed). */
export function initialTemplateData(layout, existing, { teacherInCharge = '', functionDate = '' } = {}) {
  const prev = existing && typeof existing === 'object' ? existing : {};
  const fields = {};
  for (const f of inputFields(layout)) {
    const old = prev.fields?.[f.key];
    if (old !== undefined && old !== '') fields[f.key] = old;
    else if (f.source === 'end_date') fields[f.key] = functionDate || '';
    else fields[f.key] = f.default || '';
  }
  const tables = {};
  for (const t of tableSections(layout)) {
    const old = Array.isArray(prev.tables?.[t.id]) ? prev.tables[t.id] : null;
    if (old && old.length) {
      tables[t.id] = old;
      continue;
    }
    const rows = Array.from({ length: t.rows || 1 }, () => ({}));
    (t.prefill || []).forEach((p, i) => {
      if (!rows[i]) return;
      for (const [k, v] of Object.entries(p)) rows[i][k] = v === '@teacher_in_charge' ? teacherInCharge : v;
    });
    tables[t.id] = rows;
  }
  return { fields, tables };
}

/** Server-side clean-up of submitted template data against the layout. */
export function normalizeTemplateData(layout, data) {
  const src = data && typeof data === 'object' ? data : {};
  const fields = {};
  for (const f of inputFields(layout)) {
    const value = cleanText(src.fields?.[f.key]);
    if (f.source === 'end_date') {
      fields[f.key] = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
    } else {
      fields[f.key] = value;
    }
  }
  const tables = {};
  for (const t of tableSections(layout)) {
    const rows = Array.isArray(src.tables?.[t.id]) ? src.tables[t.id].slice(0, MAX_TABLE_ROWS) : [];
    tables[t.id] = rows.map((row) => {
      const out = {};
      for (const c of t.columns) out[c.key] = cleanText(row?.[c.key]);
      return out;
    });
  }
  return { fields, tables };
}

// ---------------------------------------------------------------------------
// Values shown in a template's header fields
// ---------------------------------------------------------------------------

function daysBetween(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (Number.isNaN(a)) return '';
  if (Number.isNaN(b) || b < a) return '1';
  return String(Math.round((b - a) / 86400000) + 1);
}

/**
 * Raw value of one field. `core` holds the core details (snake_case keys),
 * `participants` the automatic count. Dates come back as YYYY-MM-DD and
 * times as HH:MM, and the caller formats them.
 */
export function fieldValue(field, { core = {}, data = {}, participants = 0 } = {}) {
  switch (field.source) {
    case 'participants':
      return String(participants || 0);
    case 'days':
      return daysBetween(core.function_date, data.fields?.end_date || core.function_date);
    case 'end_date':
    case 'input':
      return data.fields?.[field.key] || '';
    default:
      return core[field.source] || '';
  }
}

export function isDateSource(source) {
  return source === 'function_date' || source === 'end_date';
}

/** Boys / girls / total from a gender column ("M", "Male", "F", "girl"…). */
export function genderCounts(rows, key) {
  let boys = 0;
  let girls = 0;
  for (const r of rows || []) {
    const v = String((r?.extra ? r.extra[key] : r?.[key]) ?? '').trim().toLowerCase();
    if (/^(m|male|boy|b)$/.test(v)) boys += 1;
    else if (/^(f|female|girl|g)$/.test(v)) girls += 1;
  }
  return { boys, girls, total: (rows || []).length };
}

// ---------------------------------------------------------------------------
// Custom templates (added by a patron from a picture)
// ---------------------------------------------------------------------------

function keyFromLabel(label, used) {
  let base = String(label || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 24);
  if (!/^[a-z]/.test(base)) base = `f_${base}`.slice(0, 24);
  if (base.length < 2) base = 'field';
  let key = base;
  let n = 2;
  while (used.has(key)) key = `${base}_${n++}`;
  used.add(key);
  return key;
}

function customColumnKey(used) {
  let key;
  do key = `x_${Math.random().toString(36).slice(2, 10).padEnd(6, '0')}`;
  while (used.has(key));
  used.add(key);
  return key;
}

/**
 * Turns the builder's columns ([{ label, kind }]) into a column config.
 * Student name and admission number are required; standard kinds can
 * appear once. Returns { columns } or { error }.
 */
export function columnsFromKinds(list) {
  const items = (Array.isArray(list) ? list : []).filter((c) => cleanText(c?.label, 40));
  const used = new Set();
  const out = [];
  for (const c of items) {
    const label = cleanText(c.label, 40);
    const kind = Object.prototype.hasOwnProperty.call(COLUMN_KINDS, c.kind) ? c.kind : 'other';
    if (kind === 'other' || kind === 'signature') {
      out.push({ key: customColumnKey(used), label, builtin: false });
    } else {
      if (used.has(kind)) return { error: `Only one column can hold "${COLUMN_KINDS[kind]}".` };
      used.add(kind);
      out.push({ key: kind, label, builtin: true });
    }
  }
  if (!used.has('student_name')) return { error: 'One column must hold the student name.' };
  if (!used.has('admission_number')) return { error: 'One column must hold the admission or file number.' };
  if (out.length > 15) return { error: 'A template can have up to 15 columns.' };
  return { columns: normalizeColumns(out) };
}

/**
 * Validates a custom layout sent by the builder. Returns
 * { layout } (safe to store) or { error } (a plain message).
 * The header image is attached by the server, never by the browser.
 */
export function normalizeCustomLayout(input, { hasImage }) {
  const src = input && typeof input === 'object' ? input : {};
  const name = cleanText(src.name, MAX_TEMPLATE_NAME);
  if (!name) return { error: 'Give the template a name.' };

  const lines = (Array.isArray(src.headerLines) ? src.headerLines : [])
    .map((t) => cleanText(t, 120))
    .filter(Boolean)
    .slice(0, MAX_HEADER_LINES)
    .map((text, i) => ({ text, style: i === 0 ? 'title' : 'line' }));
  if (!hasImage && lines.length === 0) return { error: 'Add the header picture or type the header text.' };

  const used = new Set(['end_date']); // reserved for the "To" date
  let hasEndDate = false;
  const fields = [];
  for (const f of (Array.isArray(src.fields) ? src.fields : []).slice(0, MAX_FIELDS)) {
    const label = cleanText(f?.label, 40);
    if (!label) continue;
    const source = FIELD_SOURCES.includes(f?.source) ? f.source : 'input';
    if (source === 'end_date') {
      if (hasEndDate) continue;
      hasEndDate = true;
    }
    const key = source === 'end_date' ? 'end_date' : keyFromLabel(label, used);
    fields.push({ key, label, source, default: source === 'input' ? cleanText(f?.default) : undefined });
  }

  const { columns, error } = columnsFromKinds(src.columns);
  if (error) return { error };

  const signoff = (Array.isArray(src.signoff) ? src.signoff : [])
    .map((t) => cleanText(t, 60))
    .filter(Boolean)
    .slice(0, MAX_SIGNOFF);

  const indexLabel = cleanText(src.indexLabel, 6) || 'NO';
  const tableTitle = cleanText(src.tableTitle, 120);

  const sections = signoff.length
    ? [{ type: 'certify', blocks: signoff.map((title) => ({ title, lines: ['Name', 'Sign', 'Date'] })) }]
    : [];

  const layout = {
    name,
    description: 'Added from a picture.',
    header: { kind: hasImage ? 'image' : 'text', lines },
    fields: fields.map((f) => (f.default === undefined || f.default === '' ? { key: f.key, label: f.label, source: f.source } : f)),
    indexLabel,
    columns,
    sections,
  };
  if (tableTitle) layout.tableTitle = tableTitle;
  return { layout };
}

/** Builder-friendly form of a stored layout (for "edit a copy"). */
export function kindsFromColumns(columns) {
  return (columns || []).map((c) => ({
    label: c.label,
    kind: c.builtin ? c.key : /sign/i.test(c.label) ? 'signature' : 'other',
  }));
}

/** Makes sure a stored layout only has keys this code understands. */
export function sanitizeStoredLayout(layout) {
  if (!layout || typeof layout !== 'object') return null;
  const fields = (layout.fields || []).filter((f) => f && SAFE_KEY_RE.test(f.key) && FIELD_SOURCES.includes(f.source));
  return { ...layout, fields, columns: normalizeColumns(layout.columns) };
}
