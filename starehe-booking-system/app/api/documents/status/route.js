export const dynamic = 'force-dynamic';

// app/api/documents/status/route.js
// GET ?bookingId=…&kind=approved|kitchen
// Where the signed documents stand, for the screen that is waiting on them:
//   { status: 'processing' | 'ready' | 'email_failed' | 'failed' | null, error, pdfReady }
// Allowed: Head of Student Welfare and admin (approved), kitchen and admin
// (kitchen), and the patron who owns the booking (both).

import { NextResponse } from 'next/server';
import { documentsMessage, publicBooking } from '@/lib/publicMessages';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const bookingId = request.nextUrl.searchParams.get('bookingId');
  const kind = request.nextUrl.searchParams.get('kind') === 'kitchen' ? 'kitchen' : 'approved';
  if (!bookingId) return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });

  const admin = createAdminClient();
  const [{ data: profile }, { data: booking }] = await Promise.all([
    admin.from('users').select('role').eq('id', user.id).single(),
    admin.from('bookings').select('*').eq('id', bookingId).maybeSingle(),
  ]);
  if (!booking) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });

  const role = profile?.role;
  const allowed =
    role === 'admin' ||
    booking.club_patron_id === user.id ||
    (kind === 'approved' && ['welfare_head', 'principal', 'director'].includes(role)) ||
    (kind === 'kitchen' && role === 'kitchen');
  if (!allowed) return NextResponse.json({ error: 'You are not allowed to see this.' }, { status: 403 });

  if (kind === 'approved') {
    const status = booking.documents_status ?? (booking.pdf_path ? 'ready' : null);
    return NextResponse.json({
      status,
      error: documentsMessage('approved', status), // never the stored technical reason
      pdfReady: Boolean(booking.pdf_path),
    });
  }

  const { data: order } = await admin
    .from('kitchen_orders')
    .select('status, pdf_status')
    .eq('booking_id', bookingId)
    .maybeSingle();
  return NextResponse.json({
    status: order?.pdf_status ?? null,
    error: documentsMessage('kitchen', order?.pdf_status),
    cleared: order?.status === 'cleared',
    pdfReady: Boolean(booking.kitchen_pdf_path),
  });
}
