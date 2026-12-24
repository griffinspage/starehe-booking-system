export const dynamic = 'force-dynamic';

// app/api/approvals/history/route.js
// GET — every decision made at the logged-in approver's stage (most recent
// first), with the booking's current status so they can follow it up.
// For the Head of Student Welfare it also reports the signed documents
// (sent / email failed / failed, with the reason) and the kitchen's progress.

import { NextResponse } from 'next/server';
import { documentsMessage, publicBooking } from '@/lib/publicMessages';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { ALL_APPROVER_ROLES } from '@/utils/approvalStages';

const LIMIT = 500;

export async function GET() {
  const auth = await requireRole(ALL_APPROVER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const admin = createAdminClient();

  try {
    const { data: rows, error } = await admin
      .from('approvals')
      .select(
        'id, booking_id, decision, comment, decided_at, approver_id, bookings(*)'
      )
      .eq('approver_role', auth.role)
      .neq('decision', 'pending')
      .order('decided_at', { ascending: false, nullsFirst: false })
      .limit(LIMIT);

    if (error) throw error;

    const bookingIds = [...new Set((rows || []).map((r) => r.booking_id))];
    const approverIds = [...new Set((rows || []).map((r) => r.approver_id).filter(Boolean))];

    // Welfare and the Principal see where the signed documents stand
    const isWelfare = auth.role === 'welfare_head' || auth.role === 'principal';
    const approvedIds = isWelfare
      ? (rows || []).filter((r) => r.decision === 'approved').map((r) => r.booking_id)
      : [];

    const [{ data: lists }, { data: people }, { data: kitchenRows }] = await Promise.all([
      bookingIds.length
        ? admin.from('master_lists').select('booking_id, club_name').in('booking_id', bookingIds)
        : Promise.resolve({ data: [] }),
      approverIds.length
        ? admin.from('users').select('id, full_name, email').in('id', approverIds)
        : Promise.resolve({ data: [] }),
      approvedIds.length
        ? admin.from('kitchen_orders').select('booking_id, status, cleared_at').in('booking_id', approvedIds)
        : Promise.resolve({ data: [] }),
    ]);
    // (kitchen_orders is missing before migration 05 — the query then returns no rows)
    const kitchenOf = new Map((kitchenRows || []).map((k) => [k.booking_id, k]));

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
        documents:
          isWelfare && r.decision === 'approved'
            ? {
                status: r.bookings?.documents_status ?? (r.bookings?.pdf_path ? 'ready' : null),
                error: documentsMessage('approved', r.bookings?.documents_status),
                kitchen: kitchenOf.get(r.booking_id)?.status || null,
                kitchenClearedAt: kitchenOf.get(r.booking_id)?.cleared_at || null,
                // signed, but the Principal (asked for by the patron) hasn't yet
                awaitingPrincipal: r.bookings?.status === 'pending',
              }
            : null,
      })),
      truncated: (rows || []).length === LIMIT,
    });
  } catch (error) {
    console.error('Approval history error:', error);
    return NextResponse.json({ error: 'Could not load your approval history.' }, { status: 500 });
  }
}
