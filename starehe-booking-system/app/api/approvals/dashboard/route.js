export const dynamic = 'force-dynamic';

// app/api/approvals/dashboard/route.js
// GET            — overview for the logged-in approver's dashboard
// GET ?summary=1 — just the badge counts for the sidebar

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { getRoleQueue, getSuspendedBookings } from '@/lib/approvals';
import { ALL_APPROVER_ROLES, prerequisitesFor } from '@/utils/approvalStages';

async function unreadCount(userId) {
  const supabase = await createClient(); // RLS: own notifications only
  const { count } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  return count || 0;
}

export async function GET(request) {
  const auth = await requireRole(ALL_APPROVER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const { role, user } = auth;
  const admin = createAdminClient();

  try {
    if (request.nextUrl.searchParams.get('summary') === '1') {
      const [{ actionable }, unread] = await Promise.all([
        getRoleQueue(admin, role, { details: false }),
        unreadCount(user.id),
      ]);
      return NextResponse.json({ pendingCount: actionable.length, unreadCount: unread });
    }

    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const today = new Date().toISOString().slice(0, 10);

    const countDecided = (decision, since) => {
      let q = admin
        .from('approvals')
        .select('id', { count: 'exact', head: true })
        .eq('approver_role', role)
        .eq('decision', decision);
      if (since) q = q.gte('decided_at', since);
      return q;
    };

    const [queue, approvedRes, rejectedRes, approvedMonthRes, rejectedMonthRes, recentRes, upcomingRes, unread, suspended] =
      await Promise.all([
        getRoleQueue(admin, role),
        countDecided('approved'),
        countDecided('rejected'),
        countDecided('approved', monthStart.toISOString()),
        countDecided('rejected', monthStart.toISOString()),
        admin
          .from('approvals')
          .select('id, booking_id, decision, comment, decided_at, sequence_order, bookings(id, booking_number, function_name, booking_date, status)')
          .eq('approver_role', role)
          .neq('decision', 'pending')
          .not('decided_at', 'is', null)
          .order('decided_at', { ascending: false })
          .limit(30),
        // Functions this office cleared that are still coming up
        admin
          .from('approvals')
          .select('booking_id, bookings!inner(id, booking_number, function_name, booking_date, venue, status)')
          .eq('approver_role', role)
          .eq('decision', 'approved')
          .eq('bookings.status', 'approved')
          .gte('bookings.booking_date', today)
          .limit(50),
        unreadCount(user.id),
        getSuspendedBookings(admin),
      ]);

    for (const r of [approvedRes, rejectedRes, approvedMonthRes, rejectedMonthRes, recentRes, upcomingRes]) {
      if (r.error) throw r.error;
    }

    const recent = recentRes.data || [];
    const upcoming = (upcomingRes.data || [])
      .map((r) => r.bookings)
      .filter(Boolean)
      .sort((a, b) => String(a.booking_date).localeCompare(String(b.booking_date)))
      .slice(0, 5);

    // Club names for the bookings listed on the dashboard
    // (fetched together with the response-time inputs below: one round trip)
    const bookingIds = [...new Set([...recent.map((r) => r.booking_id), ...upcoming.map((b) => b.id)])];
    const ids = recent.map((r) => r.booking_id);
    const prereqs = prerequisitesFor(role);
    const none = Promise.resolve({ data: [] });
    const [{ data: lists }, { data: prevRows }, { data: reqRows }] = await Promise.all([
      bookingIds.length
        ? admin.from('master_lists').select('booking_id, club_name').in('booking_id', bookingIds)
        : none,
      ids.length && prereqs.length
        ? admin
            .from('approvals')
            .select('booking_id, decided_at')
            .in('booking_id', ids)
            .in('approver_role', prereqs)
        : none,
      ids.length
        ? admin.from('requisitions').select('booking_id, submitted_at, updated_at').in('booking_id', ids)
        : none,
    ]);
    const clubOf = new Map((lists || []).map((l) => [l.booking_id, l.club_name]));

    // Average response time over the recent decisions: from when the booking
    // reached this stage (the last signature it was waiting for, or the
    // requisition submission when it waits for nobody) until this stage decided.
    let avgResponseHours = null;
    if (recent.length > 0) {
      const prevAt = new Map();
      for (const p of prevRows || []) {
        if (p.decided_at && String(p.decided_at) > String(prevAt.get(p.booking_id) || '')) prevAt.set(p.booking_id, p.decided_at);
      }
      const reqAt = new Map((reqRows || []).map((r) => [r.booking_id, r.submitted_at || r.updated_at]));

      const durations = recent
        .map((r) => {
          const start = prereqs.length ? prevAt.get(r.booking_id) : reqAt.get(r.booking_id);
          if (!start || !r.decided_at) return null;
          const hours = (new Date(r.decided_at) - new Date(start)) / 3600000;
          return hours >= 0 ? hours : null;
        })
        .filter((h) => h !== null);

      if (durations.length > 0) {
        avgResponseHours = durations.reduce((s, h) => s + h, 0) / durations.length;
      }
    }

    return NextResponse.json({
      role,
      pending: queue.actionable.slice(0, 5),
      pendingCount: queue.actionable.length,
      upstreamCount: queue.upstream.length,
      suspendedCount: suspended.length,
      approvedCount: approvedRes.count || 0,
      rejectedCount: rejectedRes.count || 0,
      decidedThisMonth: (approvedMonthRes.count || 0) + (rejectedMonthRes.count || 0),
      avgResponseHours,
      unreadCount: unread,
      recent: recent.slice(0, 6).map((r) => ({
        approvalId: r.id,
        bookingId: r.booking_id,
        decision: r.decision,
        comment: r.comment,
        decidedAt: r.decided_at,
        bookingNumber: r.bookings?.booking_number,
        functionName: r.bookings?.function_name,
        functionDate: r.bookings?.booking_date,
        bookingStatus: r.bookings?.status,
        clubName: clubOf.get(r.booking_id) || null,
      })),
      upcoming: upcoming.map((b) => ({
        bookingId: b.id,
        bookingNumber: b.booking_number,
        functionName: b.function_name,
        functionDate: b.booking_date,
        venue: b.venue,
        clubName: clubOf.get(b.id) || null,
      })),
    });
  } catch (error) {
    console.error('Approver dashboard error:', error);
    return NextResponse.json({ error: 'Could not load your dashboard.' }, { status: 500 });
  }
}
