export const dynamic = 'force-dynamic';

// app/api/director/terms/route.js
// GET  — saved academic terms (newest first)
// POST { name, startDate, endDate } — save a term once; reused by every report

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireDirector } from '@/lib/director';
import { validateTerm } from '@/lib/terms';

export async function GET() {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  const { data, error } = await createAdminClient()
    .from('academic_terms')
    .select('id, name, start_date, end_date, updated_at')
    .order('start_date', { ascending: false });
  if (error) return NextResponse.json({ error: 'Could not load terms.' }, { status: 500 });
  return NextResponse.json({ terms: data || [] });
}

export async function POST(request) {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  const body = await request.json().catch(() => null);
  const admin = createAdminClient();
  const { data: others, error: listError } = await admin.from('academic_terms').select('id, name, start_date, end_date');
  if (listError) return NextResponse.json({ error: 'Could not check existing terms.' }, { status: 500 });

  const check = validateTerm(body, others);
  if (check.error) return NextResponse.json({ error: check.error }, { status: 400 });

  const { data, error } = await admin
    .from('academic_terms')
    .insert({ ...check.value, created_by: auth.user.id })
    .select('id, name, start_date, end_date, updated_at')
    .single();
  if (error) {
    console.error('Create term error:', error);
    return NextResponse.json({ error: 'Could not save the term.' }, { status: 500 });
  }
  return NextResponse.json({ term: data }, { status: 201 });
}
