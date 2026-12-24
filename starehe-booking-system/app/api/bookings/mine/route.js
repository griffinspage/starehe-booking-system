import { NextResponse } from 'next/server';
import { documentsMessage, publicBooking } from '@/lib/publicMessages';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: 'You must be logged in.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);

    const status = searchParams.get('status');
    // Search text goes inside a PostgREST filter, so characters that have a
    // meaning there (commas, brackets, wildcards, quotes…) are removed —
    // otherwise a crafted search could change the filter itself.
    const q = (searchParams.get('q') || '')
      .slice(0, 80)
      .replace(/[,()*%\\:"'`]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const STATUSES = ['pending', 'approved', 'rejected', 'completed', 'cancelled'];

    let query = supabase
      .from('bookings')
      .select('*')
      .eq('club_patron_id', user.id);

    if (status && STATUSES.includes(status)) {
      query = query.eq('status', status);
    }

    if (q) {
      query = query.or(
        `function_name.ilike.%${q}%,booking_number.ilike.%${q}%,resource_type.ilike.%${q}%`
      );
    }

    query = query.order('created_at', { ascending: false });

    const { data: bookings, error } = await query;

    if (error) {
      throw error;
    }

    // Attach any active Director suspension (RLS: patrons read their own).
    const ids = (bookings || []).map((b) => b.id);
    let reasons = new Map();
    if (ids.length > 0) {
      const { data: rows } = await supabase
        .from('booking_suspensions')
        .select('booking_id, reason, suspended_at')
        .in('booking_id', ids)
        .is('lifted_at', null);
      reasons = new Map((rows || []).map((r) => [r.booking_id, { reason: r.reason, suspendedAt: r.suspended_at }]));
    }

    // Bookings that also need the Principal: once Welfare has signed, the
    // requisition is already with the kitchen while the Principal signs.
    const principalIds = (bookings || []).filter((b) => b.status === 'pending' && b.needs_principal).map((b) => b.id);
    const welfareSigned = new Set();
    if (principalIds.length > 0) {
      const { data: rows } = await supabase
        .from('approvals')
        .select('booking_id')
        .in('booking_id', principalIds)
        .eq('approver_role', 'welfare_head')
        .eq('decision', 'approved');
      for (const r of rows || []) welfareSigned.add(r.booking_id);
    }

    return NextResponse.json({
      bookings: (bookings || []).map((b) => ({
        ...publicBooking(b),
        suspension: reasons.get(b.id) || null,
        awaitingPrincipal: welfareSigned.has(b.id),
      })),
    });
  } catch (error) {
    console.error('Load bookings error:', error);

    return NextResponse.json(
      {
        error: 'Could not load bookings.',
      },
      {
        status: 500,
      }
    );
  }
}