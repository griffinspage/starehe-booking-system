export const dynamic = 'force-dynamic';

// app/api/approvals/signature/route.js
// An approver's saved signature, used for one-click signing.
//   GET    — { hasSignature, url (short-lived), updatedAt }
//   POST   — multipart "file": PNG prepared in the browser (background
//            removed, trimmed, resized). Replaces any previous one.
//   DELETE — removes the saved signature
//
// Files live in the private "signatures" bucket under saved/<userId>/.
// Every approval still gets its OWN copy of the signature at signing time
// (see /api/approvals/decide), so replacing or deleting the saved one never
// alters documents that were already signed.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { ALL_APPROVER_ROLES } from '@/utils/approvalStages';

// Approvers and the Kitchen Department can save a signature.
const SIGNER_ROLES = [...ALL_APPROVER_ROLES, 'kitchen'];

const MAX_BYTES = 512 * 1024;
const MAX_WIDTH = 2000;
const MAX_HEIGHT = 1000;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

async function currentSignature(admin, userId) {
  const { data: profile } = await admin
    .from('users')
    .select('saved_signature_path, saved_signature_updated_at')
    .eq('id', userId)
    .single();

  if (!profile?.saved_signature_path) return { hasSignature: false, url: null, updatedAt: null, path: null };

  const { data: signed } = await admin.storage
    .from('signatures')
    .createSignedUrl(profile.saved_signature_path, 60 * 10);

  return {
    hasSignature: true,
    url: signed?.signedUrl || null,
    updatedAt: profile.saved_signature_updated_at,
    path: profile.saved_signature_path,
  };
}

function publicShape({ hasSignature, url, updatedAt }) {
  return { hasSignature, url, updatedAt };
}

export async function GET() {
  const auth = await requireRole(SIGNER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    return NextResponse.json(publicShape(await currentSignature(createAdminClient(), auth.user.id)));
  } catch (error) {
    console.error('Saved signature fetch error:', error);
    return NextResponse.json({ error: 'Could not load your saved signature.' }, { status: 500 });
  }
}

export async function POST(request) {
  const auth = await requireRole(SIGNER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const formData = await request.formData();
    const file = formData.get('file');

    if (!file || typeof file.arrayBuffer !== 'function') {
      return NextResponse.json({ error: 'Choose a signature image to upload.' }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json({ error: 'That signature image is too large.' }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const isPng = bytes.length > 24 && PNG_MAGIC.every((b, i) => bytes[i] === b);
    if (!isPng) {
      return NextResponse.json({ error: 'The signature must be a PNG image.' }, { status: 400 });
    }
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (!width || !height || width > MAX_WIDTH || height > MAX_HEIGHT) {
      return NextResponse.json({ error: 'The signature image has unexpected dimensions.' }, { status: 400 });
    }

    const admin = createAdminClient();
    const previous = await currentSignature(admin, auth.user.id);

    const path = `saved/${auth.user.id}/${Date.now()}.png`;
    const { error: uploadError } = await admin.storage
      .from('signatures')
      .upload(path, bytes, { contentType: 'image/png', upsert: false });
    if (uploadError) throw uploadError;

    const { error: updateError } = await admin
      .from('users')
      .update({ saved_signature_path: path, saved_signature_updated_at: new Date().toISOString() })
      .eq('id', auth.user.id);

    if (updateError) {
      await admin.storage.from('signatures').remove([path]);
      throw updateError;
    }

    // Best-effort cleanup of the replaced file.
    if (previous.path && previous.path !== path) {
      await admin.storage.from('signatures').remove([previous.path]);
    }

    return NextResponse.json(publicShape(await currentSignature(admin, auth.user.id)));
  } catch (error) {
    console.error('Saved signature upload error:', error);
    return NextResponse.json({ error: 'Could not save your signature.' }, { status: 500 });
  }
}

export async function DELETE() {
  const auth = await requireRole(SIGNER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const admin = createAdminClient();
    const previous = await currentSignature(admin, auth.user.id);

    const { error } = await admin
      .from('users')
      .update({ saved_signature_path: null, saved_signature_updated_at: null })
      .eq('id', auth.user.id);
    if (error) throw error;

    if (previous.path) await admin.storage.from('signatures').remove([previous.path]);

    return NextResponse.json({ hasSignature: false, url: null, updatedAt: null });
  } catch (error) {
    console.error('Saved signature delete error:', error);
    return NextResponse.json({ error: 'Could not remove your saved signature.' }, { status: 500 });
  }
}
