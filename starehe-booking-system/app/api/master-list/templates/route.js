export const dynamic = 'force-dynamic';

// app/api/master-list/templates/route.js
// GET    — the patron's own templates (added from a picture) and whether
//          automatic reading of a form picture is switched on.
// POST   — adds a template: multipart form with `layout` (JSON from the
//          builder) and an optional `image` (the cleaned header, PNG).
// DELETE — ?id=… hides one of the patron's templates. Lists that already
//          used it keep printing with it.

import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { rateLimit } from '@/lib/rateLimit';
import { isMissingSchema } from '@/lib/documents';
import { TEMPLATE_BUCKET, checkPng, publicCustomTemplate } from '@/lib/masterListTemplates';
import { MAX_CUSTOM_TEMPLATES, normalizeCustomLayout } from '@/utils/masterListTemplates';

const ROLES = ['club_patron', 'admin'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_READY = 'Adding templates is not available yet. Please try again later.';

export async function GET() {
  const auth = await requireRole(ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const supabase = await createClient();
  const { data, error } = await supabase
    .from('master_list_templates')
    .select('id, name, layout, image_path, created_at')
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (error && !isMissingSchema(error)) {
    console.error('Templates load error:', error);
    return NextResponse.json({ error: "Couldn't load your templates." }, { status: 500 });
  }

  return NextResponse.json({
    custom: (data || []).map(publicCustomTemplate),
    aiReader: Boolean(process.env.ANTHROPIC_API_KEY),
  });
}

export async function POST(request) {
  const auth = await requireRole(ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const limit = rateLimit(`template-add:${auth.user.id}`, { limit: 15, windowMs: 60 * 60 * 1000 });
  if (!limit.ok) {
    return NextResponse.json({ error: 'Too many templates added at once. Please try again later.' }, { status: 429 });
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: 'Please choose the picture again.' }, { status: 400 });
  }

  let rawLayout;
  try {
    rawLayout = JSON.parse(String(form.get('layout') || ''));
  } catch {
    return NextResponse.json({ error: 'The template details are incomplete.' }, { status: 400 });
  }

  const image = form.get('image');
  let png = null;
  if (image && typeof image === 'object' && typeof image.arrayBuffer === 'function') {
    png = Buffer.from(await image.arrayBuffer());
    if (!checkPng(png)) {
      return NextResponse.json({ error: 'The header picture could not be used. Please try another picture.' }, { status: 400 });
    }
  }

  const { layout, error: layoutError } = normalizeCustomLayout(rawLayout, { hasImage: !!png });
  if (layoutError) return NextResponse.json({ error: layoutError }, { status: 400 });

  const admin = createAdminClient();

  const { count, error: countError } = await admin
    .from('master_list_templates')
    .select('id', { count: 'exact', head: true })
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null);
  if (countError) {
    console.error('Template count error:', countError);
    return NextResponse.json({ error: isMissingSchema(countError) ? NOT_READY : "Couldn't save the template." }, { status: 500 });
  }
  if ((count || 0) >= MAX_CUSTOM_TEMPLATES) {
    return NextResponse.json(
      { error: `You can keep up to ${MAX_CUSTOM_TEMPLATES} templates. Remove one you no longer use first.` },
      { status: 400 }
    );
  }

  const id = randomUUID();
  let imagePath = null;
  if (png) {
    imagePath = `${auth.user.id}/${id}.png`;
    const { error: uploadError } = await admin.storage
      .from(TEMPLATE_BUCKET)
      .upload(imagePath, png, { contentType: 'image/png', upsert: false });
    if (uploadError) {
      console.error('Template picture upload error:', uploadError);
      return NextResponse.json({ error: "Couldn't save the header picture. Please try again." }, { status: 500 });
    }
  }

  const { data: row, error: insertError } = await admin
    .from('master_list_templates')
    .insert({ id, owner_id: auth.user.id, name: layout.name, layout, image_path: imagePath })
    .select('id, name, layout, image_path, created_at')
    .single();

  if (insertError) {
    console.error('Template save error:', insertError);
    if (imagePath) await admin.storage.from(TEMPLATE_BUCKET).remove([imagePath]);
    return NextResponse.json({ error: "Couldn't save the template. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ template: publicCustomTemplate(row) }, { status: 201 });
}

export async function DELETE(request) {
  const auth = await requireRole(ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const id = new URL(request.url).searchParams.get('id');
  if (!id || !UUID_RE.test(id)) return NextResponse.json({ error: 'Template not found.' }, { status: 404 });

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('master_list_templates')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id)
    .eq('owner_id', auth.user.id)
    .is('deleted_at', null)
    .select('id');

  if (error) {
    console.error('Template remove error:', error);
    return NextResponse.json({ error: "Couldn't remove the template." }, { status: 500 });
  }
  if (!data?.length) return NextResponse.json({ error: 'Template not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
