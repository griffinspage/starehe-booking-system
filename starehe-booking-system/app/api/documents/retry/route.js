export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// app/api/documents/retry/route.js
// POST { bookingId, kind: 'approved' | 'kitchen' }
// Runs the document step again after a failure (e.g. the email server was
// down). Returns straight away; GET /api/documents/status reports the result.
//   approved — Head of Student Welfare or admin; booking must be approved
//   kitchen  — Kitchen Department or admin; the requisition must be cleared

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { processApprovedDocuments, processKitchenDocuments, runInBackground } from '@/lib/documents';

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const bookingId = body?.bookingId;
  const kind = body?.kind === 'kitchen' ? 'kitchen' : 'approved';
  if (!bookingId) return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });

  const auth = await requireRole(kind === 'kitchen' ? ['kitchen', 'admin'] : ['welfare_head', 'principal', 'director', 'admin']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const admin = createAdminClient();

  if (kind === 'approved') {
    const { data: booking } = await admin.from('bookings').select('*').eq('id', bookingId).maybeSingle();
    if (!booking) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    if (!['approved', 'completed'].includes(booking.status)) {
      return NextResponse.json({ error: 'Only fully approved bookings have signed documents.' }, { status: 409 });
    }
    if (booking.documents_status === 'processing' && isRecent(booking.documents_updated_at)) {
      return NextResponse.json({ status: 'processing', message: 'The documents are already being prepared.' });
    }
    await admin
      .from('bookings')
      .update({ documents_status: 'processing', documents_error: null, documents_updated_at: new Date().toISOString() })
      .eq('id', bookingId);
    runInBackground(`documents retry ${bookingId}`, () =>
      processApprovedDocuments(bookingId, { actorId: auth.user.id, isRetry: true })
    );
    return NextResponse.json({ status: 'processing' });
  }

  const { data: order } = await admin.from('kitchen_orders').select('id, status, pdf_status').eq('booking_id', bookingId).maybeSingle();
  if (!order) return NextResponse.json({ error: 'This booking has no kitchen requisition.' }, { status: 404 });
  if (order.status !== 'cleared') return NextResponse.json({ error: 'Clear the requisition first.' }, { status: 409 });
  await admin.from('kitchen_orders').update({ pdf_status: 'processing', pdf_error: null }).eq('id', order.id);
  runInBackground(`kitchen documents retry ${order.id}`, () =>
    processKitchenDocuments(order.id, { actorId: auth.user.id, isRetry: true })
  );
  return NextResponse.json({ status: 'processing' });
}

// A run that started under two minutes ago is still going (or just died with
// its function); older "processing" rows can safely be retried.
function isRecent(timestamp) {
  return timestamp && Date.now() - new Date(timestamp).getTime() < 2 * 60 * 1000;
}
