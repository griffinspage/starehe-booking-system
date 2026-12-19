// lib/director.js
// Server-only helpers for the Director portal routes.

import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';

/** Returns { user } for a Director, or a ready-made error response. */
export async function requireDirector() {
  const auth = await requireRole(['director']);
  if (auth.error) return { response: NextResponse.json({ error: auth.error }, { status: auth.status }) };
  return { user: auth.user };
}

/** Reads every row of a query in pages of 1000 (PostgREST's default cap). */
export async function fetchAll(buildQuery, pageSize = 1000) {
  const rows = [];
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await buildQuery().range(start, start + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

/** Trimmed text between min and max characters, or null. */
export function cleanText(value, { min = 3, max = 1000 } = {}) {
  if (typeof value !== 'string') return null;
  const text = value.trim().replace(/\s+\n/g, '\n');
  if (text.length < min || text.length > max) return null;
  return text;
}
