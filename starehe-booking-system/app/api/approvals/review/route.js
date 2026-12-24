export const dynamic = 'force-dynamic';

// app/api/approvals/review/route.js
// GET ?bookingId=... — lets an approver (SM1-SM4, Welfare Head), the Director or admin
// view the booking's master list, its student rows, and the requisition —
// everything they need to actually review before approving and signing.
// Reads use the service-role client after the explicit role check below.
// Also returns the approval timeline, the patron's contact details and any
// active Director suspension of the booking or the club.

import { NextResponse } from 'next/server';
import { documentsMessage, publicBooking } from '@/lib/publicMessages';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { activeBookingSuspensions, activeClubSuspensions } from '@/lib/suspensions';

const APPROVER_ROLES = ['sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'principal', 'director', 'admin'];

export async function GET(request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single();
  if (!APPROVER_ROLES.includes(profile?.role)) {
    return NextResponse.json({ error: 'Approver access required.' }, { status: 403 });
  }

  const bookingId = request.nextUrl.searchParams.get('bookingId');
  if (!bookingId) return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });

  const adminSupabase = createAdminClient();

  const { data: booking, error: bookingError } = await adminSupabase
    .from('bookings')
    .select('*')
    .eq('id', bookingId)
    .single();
  if (bookingError || !booking) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });

  const { data: masterList } = await adminSupabase
    .from('master_lists')
    .select('*')
    .eq('booking_id', bookingId)
    .maybeSingle();

  let students = [];
  if (masterList) {
    const { data } = await adminSupabase
      .from('master_list_students')
      .select('*')
      .eq('master_list_id', masterList.id)
      .order('row_number', { ascending: true });
    students = data || [];
  }

  const [{ data: requisition }, { data: approvalRows }, { data: patron }] = await Promise.all([
    adminSupabase.from('requisitions').select('*').eq('booking_id', bookingId).maybeSingle(),
    adminSupabase
      .from('approvals')
      .select('id, approver_role, sequence_order, decision, comment, decided_at, approver_id')
      .eq('booking_id', bookingId)
      .order('sequence_order', { ascending: true }),
    booking.club_patron_id
      ? adminSupabase
          .from('club_patrons')
          .select('club_name, patron_name, phone_number')
          .eq('id', booking.club_patron_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  // Names of the people who decided each stage
  const approverIds = [...new Set((approvalRows || []).map((a) => a.approver_id).filter(Boolean))];
  const { data: people } = approverIds.length
    ? await adminSupabase.from('users').select('id, full_name, email').in('id', approverIds)
    : { data: [] };
  const nameOf = new Map((people || []).map((p) => [p.id, p.full_name || p.email]));

  const approvals = (approvalRows || []).map((a) => ({
    id: a.id,
    role: a.approver_role,
    order: a.sequence_order,
    decision: a.decision,
    comment: a.comment,
    decidedAt: a.decided_at,
    decidedBy: nameOf.get(a.approver_id) || null,
  }));

  const [bookingSuspensions, clubSuspensions] = await Promise.all([
    activeBookingSuspensions(adminSupabase, [bookingId]),
    booking.club_patron_id ? activeClubSuspensions(adminSupabase, [booking.club_patron_id]) : Promise.resolve(new Map()),
  ]);

  return NextResponse.json({
    booking: publicBooking(booking),
    masterList,
    students,
    requisition,
    approvals,
    patron,
    suspension: bookingSuspensions.get(bookingId) || null,
    clubSuspension: clubSuspensions.get(booking.club_patron_id) || null,
    viewerRole: profile.role,
  });
}