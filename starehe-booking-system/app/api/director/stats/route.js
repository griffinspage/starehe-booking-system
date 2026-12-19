export const dynamic = 'force-dynamic';

// app/api/director/stats/route.js
// GET ?from=YYYY-MM-DD&to=YYYY-MM-DD&basis=created|function&bucket=day|week|month
// Booking counts for the Director's chosen period (week / month / term / year).
//   basis=created  — counted by the day the booking was made (default)
//   basis=function — counted by the day of the function itself
// Dates are school-calendar dates (Africa/Nairobi), both ends inclusive.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireDirector, fetchAll } from '@/lib/director';
import { activeBookingSuspensions } from '@/lib/suspensions';
import { addDays, buildBuckets, daysBetween, isValidDate, schoolDateOf } from '@/utils/periods';

const MAX_DAYS = 400;
const STATUSES = ['pending', 'approved', 'rejected', 'completed', 'cancelled'];

export async function GET(request) {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  const params = request.nextUrl.searchParams;
  const from = params.get('from');
  const to = params.get('to');
  const basis = params.get('basis') === 'function' ? 'function' : 'created';
  const bucket = ['day', 'week', 'month'].includes(params.get('bucket')) ? params.get('bucket') : 'day';

  if (!isValidDate(from) || !isValidDate(to) || to < from) {
    return NextResponse.json({ error: 'Choose a valid date range.' }, { status: 400 });
  }
  if (daysBetween(from, to) > MAX_DAYS) {
    return NextResponse.json({ error: `The range can be at most ${MAX_DAYS} days.` }, { status: 400 });
  }

  try {
    const admin = createAdminClient();
    const rows = await fetchAll(() => {
      let q = admin.from('bookings').select('id, booking_type, status, club_patron_id, created_at, booking_date');
      if (basis === 'created') {
        // Midnight at the school (UTC+3, no daylight saving) on both ends.
        q = q.gte('created_at', `${from}T00:00:00+03:00`).lt('created_at', `${addDays(to, 1)}T00:00:00+03:00`);
      } else {
        q = q.gte('booking_date', from).lte('booking_date', to);
      }
      return q.order('created_at', { ascending: true });
    });

    const club = rows.filter((r) => r.booking_type === 'club_function');
    const teacherCount = rows.filter((r) => r.booking_type === 'teacher').length;

    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    for (const r of club) if (byStatus[r.status] !== undefined) byStatus[r.status] += 1;

    const suspensions = await activeBookingSuspensions(admin, club.map((r) => r.id));

    // Time series
    const buckets = buildBuckets(from, to, bucket).map((b) => ({ ...b, count: 0 }));
    for (const r of club) {
      const day = basis === 'created' ? schoolDateOf(r.created_at) : r.booking_date;
      const target = buckets.find((b) => day >= b.from && day <= b.to);
      if (target) target.count += 1;
    }

    // Busiest clubs
    const perClub = new Map();
    for (const r of club) {
      if (!r.club_patron_id) continue;
      perClub.set(r.club_patron_id, (perClub.get(r.club_patron_id) || 0) + 1);
    }
    const topIds = [...perClub.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    const { data: patrons } = topIds.length
      ? await admin.from('users').select('id, club_name, full_name').in('id', topIds.map(([id]) => id))
      : { data: [] };
    const nameOf = new Map((patrons || []).map((p) => [p.id, p.club_name || p.full_name || 'Club']));

    return NextResponse.json({
      from,
      to,
      basis,
      bucket,
      total: club.length,
      byStatus,
      suspended: suspensions.size,
      teacherBookings: teacherCount,
      activeClubs: perClub.size,
      series: buckets.map(({ key, label, from: f, to: t, count }) => ({ key, label, from: f, to: t, count })),
      topClubs: topIds.map(([id, count]) => ({ patronId: id, clubName: nameOf.get(id) || 'Club', count })),
    });
  } catch (error) {
    console.error('Director stats error:', error);
    return NextResponse.json({ error: 'Could not load booking statistics.' }, { status: 500 });
  }
}
