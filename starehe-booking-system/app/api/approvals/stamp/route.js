export const dynamic = 'force-dynamic';

// app/api/approvals/stamp/route.js
// The signer's saved office stamp, applied with one click when signing.
//   GET    — { hasStamp, url (short-lived), updatedAt, setupNeeded? }
//   POST   — multipart "file": PNG prepared in the browser (background
//            removed, trimmed, resized). Replaces any previous one.
//   DELETE — removes the saved stamp
//
// Approvers (SM1–SM4, Head of Student Welfare) and the Kitchen Department.
// Files live in the private "signatures" bucket under saved-stamps/<userId>/.
// Each signed document gets its OWN copy at signing time (lib/signatures.js).

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { ALL_APPROVER_ROLES } from '@/utils/approvalStages';
import { isMissingSchema } from '@/lib/documents';

const SIGNER_ROLES = [...ALL_APPROVER_ROLES, 'kitchen'];
const MAX_BYTES = 768 * 1024;
const MAX_SIDE = 2000;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const SETUP_MESSAGE = "Stamps aren't switched on yet. Please contact the system administrator.";

async function currentStamp(admin, userId) {
  const { data: profile, error } = await admin.from('users').select('*').eq('id', userId).single();
  if (error) throw error;
  if (!('saved_stamp_path' in (profile || {}))) return { hasStamp: false, url: null, updatedAt: null, path: null, setupNeeded: SETUP_MESSAGE };
  if (!profile.saved_stamp_path) return { hasStamp: false, url: null, updatedAt: null, path: null };

  const { data: signed } = await admin.storage.from('signatures').createSignedUrl(profile.saved_stamp_path, 60 * 10);
  return { hasStamp: true, url: signed?.signedUrl || null, updatedAt: profile.saved_stamp_updated_at, path: profile.saved_stamp_path };
}

function publicShape({ hasStamp, url, updatedAt, setupNeeded }) {
  return { hasStamp, url, updatedAt, ...(setupNeeded ? { setupNeeded } : {}) };
}

export async function GET() {
  const auth = await requireRole(SIGNER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });
  try {
    return NextResponse.json(publicShape(await currentStamp(createAdminClient(), auth.user.id)));
  } catch (error) {
    console.error('Saved stamp fetch error:', error);
    return NextResponse.json({ error: 'Could not load your saved stamp.' }, { status: 500 });
  }
}

export async function POST(request) {
  const auth = await requireRole(SIGNER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const formData = await request.formData();
    const file = formData.get('file');
    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'Choose a stamp image to upload.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) return NextResponse.json({ error: 'That stamp image is too large.' }, { status: 400 });

    const bytes = Buffer.from(await file.arrayBuffer());
    const isPng = bytes.length > 24 && PNG_MAGIC.every((b, i) => bytes[i] === b);
    if (!isPng) return NextResponse.json({ error: 'The stamp must be a PNG image.' }, { status: 400 });
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) {
      return NextResponse.json({ error: 'The stamp image has unexpected dimensions.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const previous = await currentStamp(admin, auth.user.id);
    if (previous.setupNeeded) return NextResponse.json({ error: SETUP_MESSAGE }, { status: 503 });

    const path = `saved-stamps/${auth.user.id}/${Date.now()}.png`;
    const { error: uploadError } = await admin.storage.from('signatures').upload(path, bytes, { contentType: 'image/png', upsert: false });
    if (uploadError) throw uploadError;

    const { error: updateError } = await admin
      .from('users')
      .update({ saved_stamp_path: path, saved_stamp_updated_at: new Date().toISOString() })
      .eq('id', auth.user.id);
    if (updateError) {
      await admin.storage.from('signatures').remove([path]);
      if (isMissingSchema(updateError)) return NextResponse.json({ error: SETUP_MESSAGE }, { status: 503 });
      throw updateError;
    }

    if (previous.path && previous.path !== path) await admin.storage.from('signatures').remove([previous.path]);

    return NextResponse.json(publicShape(await currentStamp(admin, auth.user.id)));
  } catch (error) {
    console.error('Saved stamp upload error:', error);
    return NextResponse.json({ error: 'Could not save your stamp.' }, { status: 500 });
  }
}

export async function DELETE() {
  const auth = await requireRole(SIGNER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const admin = createAdminClient();
    const previous = await currentStamp(admin, auth.user.id);
    if (previous.setupNeeded) return NextResponse.json({ hasStamp: false, url: null, updatedAt: null });

    const { error } = await admin.from('users').update({ saved_stamp_path: null, saved_stamp_updated_at: null }).eq('id', auth.user.id);
    if (error) throw error;
    if (previous.path) await admin.storage.from('signatures').remove([previous.path]);

    return NextResponse.json({ hasStamp: false, url: null, updatedAt: null });
  } catch (error) {
    console.error('Saved stamp delete error:', error);
    return NextResponse.json({ error: 'Could not remove your saved stamp.' }, { status: 500 });
  }
}
