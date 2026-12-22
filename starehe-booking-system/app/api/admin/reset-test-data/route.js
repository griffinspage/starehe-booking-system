export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// app/api/admin/reset-test-data/route.js
// Admin → Clear test data.
//   GET  — what would be cleared (counts) and what is kept
//   POST { confirm: 'CLEAR TEST DATA' } — clears it
//
// The database part runs in one transaction (public.reset_test_data, from
// migration 07): bookings and everything attached to them, notifications,
// logs, teacher contacts, club suspensions; resources go back to available
// and booking numbers restart at 000001. Accounts, saved signatures/stamps,
// club profiles, resources and term dates are kept.
// Afterwards the stored PDFs and per-document signature/stamp copies are
// removed from storage (saved signatures and stamps are kept).

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';

const CONFIRM_PHRASE = 'CLEAR TEST DATA';

// Folders in the "signatures" bucket that hold saved (reusable) images.
const KEEP_SIGNATURE_FOLDERS = new Set(['saved', 'saved-stamps']);

async function count(admin, table, build = (q) => q) {
  const { count: n, error } = await build(admin.from(table).select('*', { count: 'exact', head: true }));
  return error ? 0 : n || 0;
}

export async function GET() {
  const auth = await requireRole(['admin']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const admin = createAdminClient();
  const [bookings, teacherBookings, notifications, inventoryLogs, clubSuspensions, users, resources] = await Promise.all([
    count(admin, 'bookings'),
    count(admin, 'bookings', (q) => q.eq('booking_type', 'teacher')),
    count(admin, 'notifications'),
    count(admin, 'inventory_logs'),
    count(admin, 'club_suspensions', (q) => q.is('lifted_at', null)),
    count(admin, 'users'),
    count(admin, 'resources'),
  ]);

  return NextResponse.json({
    clears: { bookings, clubBookings: bookings - teacherBookings, teacherBookings, notifications, inventoryLogs, clubSuspensions },
    keeps: { users, resources },
    confirmPhrase: CONFIRM_PHRASE,
  });
}

/** Removes every file under `prefix` (recursing into folders). Returns the count. */
async function removeFolder(storage, prefix) {
  let removed = 0;
  for (;;) {
    const { data: entries, error } = await storage.list(prefix, { limit: 1000 });
    if (error) throw error;
    const list = entries || [];
    for (const folder of list.filter((e) => !e.id)) removed += await removeFolder(storage, `${prefix}/${folder.name}`);
    const files = list.filter((e) => e.id).map((e) => `${prefix}/${e.name}`);
    if (files.length) {
      const { error: removeError } = await storage.remove(files);
      if (removeError) throw removeError;
      removed += files.length;
    }
    // a full page means there may be more; removed items drop out of the next page
    if (list.length < 1000) break;
  }
  return removed;
}

/** Empties a bucket's top-level folders, except the ones to keep. */
async function clearBucket(admin, bucket, keep = new Set()) {
  const storage = admin.storage.from(bucket);
  const { data: top, error } = await storage.list('', { limit: 1000 });
  if (error) throw error;
  let removed = 0;
  for (const entry of top || []) {
    if (keep.has(entry.name)) continue;
    if (entry.id) {
      await storage.remove([entry.name]);
      removed += 1;
    } else {
      removed += await removeFolder(storage, entry.name);
    }
  }
  return removed;
}

export async function POST(request) {
  const auth = await requireRole(['admin']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const body = await request.json().catch(() => ({}));
  if (String(body?.confirm || '').trim().toUpperCase() !== CONFIRM_PHRASE) {
    return NextResponse.json({ error: `Type ${CONFIRM_PHRASE} to confirm.` }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: summary, error } = await admin.rpc('reset_test_data', { p_admin: auth.user.id });
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') {
      return NextResponse.json(
        { error: 'This needs database migration 07 (2026-12-23_07_reset_test_data.sql). Run it in Supabase, then try again.' },
        { status: 503 }
      );
    }
    console.error('Reset test data failed:', error);
    return NextResponse.json({ error: `Nothing was cleared: ${error.message}` }, { status: 500 });
  }

  // Database is clear; now tidy storage. A storage hiccup doesn't undo the
  // reset — it is reported so the admin knows a few files may remain.
  const files = { documents: 0, signatures: 0 };
  let storageWarning = null;
  try {
    files.documents = await clearBucket(admin, 'documents');
    files.signatures = await clearBucket(admin, 'signatures', KEEP_SIGNATURE_FOLDERS);
  } catch (storageError) {
    console.error('Reset storage cleanup failed:', storageError);
    storageWarning = 'The records were cleared, but some stored PDF or signature files could not be removed. They are no longer linked to anything.';
  }

  return NextResponse.json({ status: 'cleared', summary, files, storageWarning });
}
