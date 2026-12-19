export const dynamic = 'force-dynamic';

// app/api/director/bookings/suspension/route.js
// POST { bookingId, action: 'suspend', reason }
// POST { bookingId, action: 'lift', note? }
//
// Suspending pauses the booking wherever it is in the chain: no approver can
// sign or reject it (enforced here, in /api/approvals/decide and by a database
// trigger). Every approver — including those the booking hasn't reached yet —
// and the patron are notified at once. Lifting resumes it where it stopped.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireDirector, cleanText } from '@/lib/director';
import { activeBookingSuspensions, approverUserIds, notify } from '@/lib/suspensions';

const SUSPENDABLE = ['pending', 'approved'];

export async function POST(request) {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const { bookingId, action } = body || {};
  if (!bookingId || !['suspend', 'lift'].includes(action)) {
    return NextResponse.json({ error: 'bookingId and a valid action are required.' }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: booking } = await admin
    .from('bookings')
    .select('id, booking_number, function_name, status, booking_type, club_patron_id')
    .eq('id', bookingId)
    .maybeSingle();
  if (!booking || booking.booking_type !== 'club_function') {
    return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
  }

  const { data: ml } = await admin.from('master_lists').select('club_name, function_name').eq('booking_id', bookingId).maybeSingle();
  const clubName = ml?.club_name || 'the club';
  const label = `${ml?.function_name || booking.function_name || 'Club function'} (${clubName}, ${booking.booking_number})`;
  const active = (await activeBookingSuspensions(admin, [bookingId])).get(bookingId);

  try {
    if (action === 'suspend') {
      const reason = cleanText(body.reason, { min: 3, max: 1000 });
      if (!reason) {
        return NextResponse.json({ error: 'Give a reason for the suspension (3–1000 characters).' }, { status: 400 });
      }
      if (!SUSPENDABLE.includes(booking.status)) {
        return NextResponse.json({ error: `This booking is already ${booking.status}; it cannot be suspended.` }, { status: 409 });
      }
      if (active) return NextResponse.json({ error: 'This booking is already suspended.' }, { status: 409 });

      const { data: row, error } = await admin
        .from('booking_suspensions')
        .insert({ booking_id: bookingId, reason, suspended_by: auth.user.id })
        .select('id, suspended_at')
        .single();
      if (error) {
        // 23505 = another suspension landed first (one active row per booking)
        if (error.code === '23505') return NextResponse.json({ error: 'This booking is already suspended.' }, { status: 409 });
        throw error;
      }

      const approverIds = await approverUserIds(admin);
      await notify(admin, [
        ...approverIds.map((id) => ({
          user_id: id,
          booking_id: bookingId,
          type: 'booking_suspended',
          title: 'Suspended by Director',
          message: `Suspended by Director: ${label}. Reason: ${reason}. No approvals can be recorded until it is lifted.`,
        })),
        {
          user_id: booking.club_patron_id,
          booking_id: bookingId,
          type: 'booking_suspended',
          title: 'Booking suspended by the Director',
          message: `The Director has suspended your booking ${label}. Reason: ${reason}`,
        },
      ]);

      return NextResponse.json({ suspension: { id: row.id, reason, suspendedAt: row.suspended_at } });
    }

    // action === 'lift'
    if (!active) return NextResponse.json({ error: 'This booking is not suspended.' }, { status: 409 });
    const note = body.note ? cleanText(body.note, { min: 1, max: 1000 }) : null;
    if (body.note && !note) return NextResponse.json({ error: 'The note can be at most 1000 characters.' }, { status: 400 });

    const { data: lifted, error } = await admin
      .from('booking_suspensions')
      .update({ lifted_at: new Date().toISOString(), lifted_by: auth.user.id, lift_note: note })
      .eq('id', active.id)
      .is('lifted_at', null)
      .select('id');
    if (error) throw error;
    if (!lifted?.length) return NextResponse.json({ error: 'This booking is not suspended.' }, { status: 409 });

    const approverIds = await approverUserIds(admin);
    const extra = note ? ` Note: ${note}` : '';
    await notify(admin, [
      ...approverIds.map((id) => ({
        user_id: id,
        booking_id: bookingId,
        type: 'booking_reinstated',
        title: 'Suspension lifted',
        message: `The Director lifted the suspension on ${label}. It continues from where it stopped.${extra}`,
      })),
      {
        user_id: booking.club_patron_id,
        booking_id: bookingId,
        type: 'booking_reinstated',
        title: 'Suspension lifted',
        message: `The Director lifted the suspension on your booking ${label}.${extra}`,
      },
    ]);

    return NextResponse.json({ suspension: null });
  } catch (error) {
    console.error('Booking suspension error:', error);
    return NextResponse.json({ error: 'Could not update the suspension.' }, { status: 500 });
  }
}
