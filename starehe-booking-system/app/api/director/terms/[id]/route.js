export const dynamic = 'force-dynamic';

// app/api/director/terms/[id]/route.js
// PATCH  { name, startDate, endDate } — edit a saved term
// DELETE — remove a term (reports are recalculated live, nothing else changes)

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireDirector } from '@/lib/director';
import { validateTerm } from '@/lib/terms';

export async function PATCH(request, { params }) {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  const body = await request.json().catch(() => null);
  const admin = createAdminClient();
  const { data: all, error: listError } = await admin.from('academic_terms').select('id, name, start_date, end_date');
  if (listError) return NextResponse.json({ error: 'Could not check existing terms.' }, { status: 500 });
  if (!all.some((t) => t.id === params.id)) return NextResponse.json({ error: 'Term not found.' }, { status: 404 });

  const check = validateTerm(body, all.filter((t) => t.id !== params.id));
  if (check.error) return NextResponse.json({ error: check.error }, { status: 400 });

  const { data, error } = await admin
    .from('academic_terms')
    .update({ ...check.value, updated_at: new Date().toISOString() })
    .eq('id', params.id)
    .select('id, name, start_date, end_date, updated_at')
    .single();
  if (error) {
    console.error('Update term error:', error);
    return NextResponse.json({ error: 'Could not save the term.' }, { status: 500 });
  }
  return NextResponse.json({ term: data });
}

export async function DELETE(request, { params }) {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  const { data, error } = await createAdminClient().from('academic_terms').delete().eq('id', params.id).select('id');
  if (error) return NextResponse.json({ error: 'Could not delete the term.' }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: 'Term not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
