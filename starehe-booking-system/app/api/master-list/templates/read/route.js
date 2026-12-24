export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// app/api/master-list/templates/read/route.js
// POST (multipart `image`, a JPEG) — reads a photo of a paper form and
// suggests a template: header text, where the header ends, the form's
// fields, the table columns and the sign-off lines. The patron checks and
// edits the suggestion before saving. Filled-in details (names, numbers)
// are ignored, and the photo is not stored.
//
// Switched on only when ANTHROPIC_API_KEY is set on the server; without it
// the patron fills the details in themselves.

import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { rateLimit } from '@/lib/rateLimit';
import { isJpeg } from '@/lib/masterListTemplates';

const NOT_AVAILABLE = 'Automatic reading is not available. Please fill in the details yourself.';
const COULD_NOT_READ = "The form couldn't be read. Please fill in the details yourself.";

const FIELD_KINDS = [
  'club_name',
  'function_name',
  'venue',
  'function_date',
  'end_date',
  'departure_time',
  'teacher_in_charge',
  'purpose',
  'participants',
  'days',
  'other',
];
const COLUMN_KINDS = [
  'student_name',
  'admission_number',
  'class',
  'stream',
  'phone_number',
  'parent_contact',
  'remarks',
  'signature',
  'other',
];

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_form', 'name', 'header_lines', 'header_bottom', 'index_label', 'table_title', 'fields', 'columns', 'signoff'],
  properties: {
    is_form: { type: 'boolean', description: 'True if the picture shows a paper form or list with a table of people.' },
    name: { type: 'string', description: 'A short name for this form, e.g. "Music festival participants form".' },
    header_lines: {
      type: 'array',
      items: { type: 'string' },
      description: 'Printed header text from top to bottom (organisation name, address, form title). No handwriting.',
    },
    header_bottom: {
      type: 'number',
      description: 'Where the printed header (logos and header text) ends, as a fraction of the picture height from 0 (top) to 1 (bottom).',
    },
    index_label: { type: 'string', description: 'Heading of the row-number column, e.g. "NO", "S/N" or "#". Empty if none.' },
    table_title: { type: 'string', description: 'Printed heading just above the people table, or empty.' },
    fields: {
      type: 'array',
      description: 'Printed fill-in labels between the header and the table (e.g. "VENUE", "FROM"), in reading order.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'kind'],
        properties: {
          label: { type: 'string' },
          kind: { type: 'string', enum: FIELD_KINDS },
        },
      },
    },
    columns: {
      type: 'array',
      description: 'Column headings of the people table, left to right, excluding the row-number column.',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['label', 'kind'],
        properties: {
          label: { type: 'string' },
          kind: { type: 'string', enum: COLUMN_KINDS },
        },
      },
    },
    signoff: {
      type: 'array',
      items: { type: 'string' },
      description: 'Printed sign-off lines below the table, e.g. "Head of Institution". Not rubber stamps that were added by hand.',
    },
  },
};

const SYSTEM = `You turn a photo of a paper school form into a reusable, blank template description for a school booking system in Kenya.

Rules:
- Copy only PRINTED wording: the header, the labels of fill-in fields, the table column headings and printed sign-off lines.
- Never copy filled-in or handwritten entries such as student names, admission or file numbers, phone numbers, dates, signatures or stamps. They are private and must not appear in your answer.
- Keep the form's own wording and capitalisation for labels.
- Field kinds: club_name (club, society, movement or team), function_name (event or activity), venue, function_date (date or "from" date), end_date ("to" or return date), departure_time, teacher_in_charge (teacher or contact person), purpose, participants (number of participants or total), days (number of days), other (anything else).
- Column kinds: student_name (name), admission_number (admission, ADM, file or registration number), class, stream, phone_number, parent_contact, remarks, signature (a column for signing), other.
- If the picture is not a form, set is_form to false and leave the lists empty.`;

function clean(value, max) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function toSuggestion(raw) {
  const fields = (raw.fields || [])
    .map((f) => ({ label: clean(f.label, 40), source: f.kind === 'other' ? 'input' : f.kind }))
    .filter((f) => f.label && (FIELD_KINDS.includes(f.source) || f.source === 'input'))
    .slice(0, 14);
  const columns = (raw.columns || [])
    .map((c) => ({ label: clean(c.label, 40), kind: COLUMN_KINDS.includes(c.kind) ? c.kind : 'other' }))
    .filter((c) => c.label)
    .slice(0, 15);
  const bottom = Number(raw.header_bottom);
  return {
    name: clean(raw.name, 60),
    headerLines: (raw.header_lines || []).map((t) => clean(t, 120)).filter(Boolean).slice(0, 8),
    headerBottom: Number.isFinite(bottom) ? Math.min(0.7, Math.max(0.05, bottom)) : null,
    indexLabel: clean(raw.index_label, 6),
    tableTitle: clean(raw.table_title, 120),
    fields,
    columns,
    signoff: (raw.signoff || []).map((t) => clean(t, 60)).filter(Boolean).slice(0, 6),
  };
}

export async function POST(request) {
  const auth = await requireRole(['club_patron', 'admin']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: NOT_AVAILABLE }, { status: 503 });

  const limit = rateLimit(`template-read:${auth.user.id}`, { limit: 10, windowMs: 60 * 60 * 1000 });
  if (!limit.ok) {
    return NextResponse.json({ error: 'Too many pictures read at once. Please try again later.' }, { status: 429 });
  }

  let buffer;
  try {
    const form = await request.formData();
    const image = form.get('image');
    if (!image || typeof image.arrayBuffer !== 'function') throw new Error('no image');
    buffer = Buffer.from(await image.arrayBuffer());
  } catch {
    return NextResponse.json({ error: 'Please choose the picture again.' }, { status: 400 });
  }
  if (!isJpeg(buffer)) return NextResponse.json({ error: 'Please choose the picture again.' }, { status: 400 });

  try {
    const client = new Anthropic({ timeout: 55_000, maxRetries: 1 });
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: buffer.toString('base64') } },
            { type: 'text', text: 'Describe this form as a blank template.' },
          ],
        },
      ],
    });

    if (response.stop_reason === 'refusal' || response.stop_reason === 'max_tokens') {
      console.error('Template read stopped:', response.stop_reason, response.stop_details?.category);
      return NextResponse.json({ error: COULD_NOT_READ }, { status: 422 });
    }

    const text = response.content
      .filter((b) => b.type === 'text')
      .map((b) => b.text)
      .join('');
    const raw = JSON.parse(text);
    if (!raw?.is_form) {
      return NextResponse.json({ error: "This picture doesn't look like a form. Please try another picture." }, { status: 422 });
    }
    return NextResponse.json({ suggestion: toSuggestion(raw) });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      console.error('Template read rate limited:', error.status);
      return NextResponse.json({ error: 'Automatic reading is busy. Please try again in a minute.' }, { status: 429 });
    }
    if (error instanceof Anthropic.APIError) {
      console.error('Template read API error:', error.status, error.message);
    } else {
      console.error('Template read error:', error);
    }
    return NextResponse.json({ error: COULD_NOT_READ }, { status: 502 });
  }
}
