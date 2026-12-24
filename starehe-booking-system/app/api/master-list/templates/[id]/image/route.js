export const dynamic = 'force-dynamic';

// app/api/master-list/templates/[id]/image/route.js
// GET — the cleaned header picture of a custom template. Row-level security
// decides who may see it (its owner and staff); the file itself sits in a
// private bucket and is streamed from here.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { TEMPLATE_BUCKET } from '@/lib/masterListTemplates';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(_request, { params }) {
  const id = params?.id;
  if (!id || !UUID_RE.test(id)) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: row } = await supabase.from('master_list_templates').select('image_path').eq('id', id).maybeSingle();
  if (!row?.image_path) return NextResponse.json({ error: 'Not found.' }, { status: 404 });

  const { data: file, error } = await createAdminClient().storage.from(TEMPLATE_BUCKET).download(row.image_path);
  if (error || !file) {
    console.error('Template picture read error:', error);
    return NextResponse.json({ error: 'Not found.' }, { status: 404 });
  }

  return new NextResponse(Buffer.from(await file.arrayBuffer()), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
