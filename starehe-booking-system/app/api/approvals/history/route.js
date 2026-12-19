export const dynamic = 'force-dynamic';

// app/api/approvals/history/route.js
// GET — every decision made at the logged-in approver's stage (most recent
// first), with the booking's current status so they can follow it up.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { APPROVAL_CHAIN } from '@/utils/approvalStages';

const LIMIT = 500;

export async function GET() {
  const auth = await requireRole(APPROVAL_CHAIN);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const admin = createAdminClient();

  try {
    const { data: rows, error } = await admin
      .from('approvals')
      .select(
        'id, booking_id, decision, comment, decided_at, approver_id, bookings(id, booking_number, function_name, booking_date, venue, status)'
      )
      .eq('approver_role', auth.role)
      .neq('decision', 'pending')
      .order('decided_at', { ascending: false, nullsFirst: false })
      .limit(LIMIT);

    if (error) throw error;

    const bookingIds = [...new Set((rows || []).map((r) => r.booking_id))];
    const approverIds = [...new Set((rows || []).map((r) => r.approver_id).filter(Boolean))];

    const [{ data: lists }, { data: people }] = await Promise.all([
      bookingIds.length
        ? admin.from('master_lists').select('booking_id, club_name').in('booking_id', bookingIds)
        : Promise.resolve({ data: [] }),
      approverIds.length
        ? admin.from('users').select('id, full_name, email').in('id', approverIds)
        : Promise.resolve({ data: [] }),
    ]);

    const clubOf = new Map((lists || []).map((l) => [l.booking_id, l.club_name]));
    const nameOf = new Map((people || []).map((p) => [p.id, p.full_name || p.email]));

    return NextResponse.json({
      items: (rows || []).map((r) => ({
        approvalId: r.id,
        bookingId: r.booking_id,
        decision: r.decision,
        comment: r.comment,
        decidedAt: r.decided_at,
        decidedBy: nameOf.get(r.approver_id) || null,
        bookingNumber: r.bookings?.booking_number,
        functionName: r.bookings?.function_name,
        functionDate: r.bookings?.booking_date,
        venue: r.bookings?.venue,
        bookingStatus: r.bookings?.status,
        clubName: clubOf.get(r.booking_id) || null,
      })),
      truncated: (rows || []).length === LIMIT,
    });
  } catch (error) {
    console.error('Approval history error:', error);
    return NextResponse.json({ error: 'Could not load your approval history.' }, { status: 500 });
  }
}
