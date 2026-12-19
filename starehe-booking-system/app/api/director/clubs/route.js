export const dynamic = 'force-dynamic';

// app/api/director/clubs/route.js
// GET — every registered club (one club per patron account) with its patron,
// contact details, booking activity and any active Director suspension.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireDirector, fetchAll } from '@/lib/director';
import { activeClubSuspensions } from '@/lib/suspensions';
import { realPatronName } from '@/utils/patronName';

export async function GET() {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  try {
    const admin = createAdminClient();
    const [patrons, info, bookings, suspensions] = await Promise.all([
      fetchAll(() =>
        admin
          .from('users')
          .select('id, full_name, email, phone, club_name, created_at')
          .eq('role', 'club_patron')
          .order('club_name', { ascending: true })
      ),
      fetchAll(() => admin.from('club_patrons').select('id, club_name, patron_name, phone_number')),
      fetchAll(() =>
        admin.from('bookings').select('club_patron_id, status, created_at').eq('booking_type', 'club_function')
      ),
      activeClubSuspensions(admin, null),
    ]);

    const infoBy = new Map(info.map((i) => [i.id, i]));
    const stats = new Map();
    for (const b of bookings) {
      if (!b.club_patron_id) continue;
      const s = stats.get(b.club_patron_id) || { total: 0, pending: 0, approved: 0, rejected: 0, last: null };
      s.total += 1;
      if (b.status === 'pending') s.pending += 1;
      if (b.status === 'approved' || b.status === 'completed') s.approved += 1;
      if (b.status === 'rejected') s.rejected += 1;
      if (!s.last || b.created_at > s.last) s.last = b.created_at;
      stats.set(b.club_patron_id, s);
    }

    const clubs = patrons.map((p) => {
      const extra = infoBy.get(p.id);
      const s = stats.get(p.id) || { total: 0, pending: 0, approved: 0, rejected: 0, last: null };
      return {
        patronId: p.id,
        clubName: p.club_name || extra?.club_name || 'Unnamed club',
        patronName: realPatronName({ patronName: extra?.patron_name, fullName: p.full_name, clubName: p.club_name }),
        email: p.email,
        phone: extra?.phone_number || p.phone || null,
        registeredAt: p.created_at,
        totalBookings: s.total,
        inProgress: s.pending,
        approved: s.approved,
        rejected: s.rejected,
        lastBookingAt: s.last,
        suspension: suspensions.get(p.id) || null,
      };
    });

    return NextResponse.json({ clubs });
  } catch (error) {
    console.error('Director clubs error:', error);
    return NextResponse.json({ error: 'Could not load clubs.' }, { status: 500 });
  }
}
