export const dynamic = 'force-dynamic';

// app/api/director/overview/route.js
// GET — live numbers for the Director's dashboard (independent of the
// period picker) plus the saved term dates.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireDirector } from '@/lib/director';
import { listDirectorBookings } from '@/lib/directorBookings';
import { activeClubSuspensions } from '@/lib/suspensions';
import { todayAtSchool } from '@/utils/periods';

export async function GET() {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  try {
    const admin = createAdminClient();
    const [bookings, clubSuspensions, clubsRes, termsRes] = await Promise.all([
      listDirectorBookings(admin),
      activeClubSuspensions(admin, null),
      admin.from('users').select('id', { count: 'exact', head: true }).eq('role', 'club_patron'),
      admin.from('academic_terms').select('id, name, start_date, end_date').order('start_date', { ascending: false }),
    ]);
    if (termsRes.error) throw termsRes.error;

    const today = todayAtSchool();
    const live = bookings.filter((b) => !b.suspension);
    const inApproval = live.filter((b) => b.stage.key === 'in_approval');
    const upcoming = bookings
      .filter((b) => b.status === 'approved' && b.functionDate && b.functionDate >= today)
      .sort((a, b) => a.functionDate.localeCompare(b.functionDate));

    return NextResponse.json({
      counts: {
        inApproval: inApproval.length,
        drafts: live.filter((b) => b.stage.key === 'draft').length,
        suspendedBookings: bookings.filter((b) => b.suspension).length,
        clubs: clubsRes.count || 0,
        suspendedClubs: clubSuspensions.size,
        upcoming: upcoming.length,
      },
      // Where requests are sitting right now, SM1 → Welfare (and the Principal / Director)
      byStage: ['sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'principal', 'director'].map((role) => ({
        role,
        count: inApproval.filter((b) => (b.stage.roles || []).includes(role)).length,
      })),
      upcoming: upcoming.slice(0, 5),
      suspended: bookings.filter((b) => b.suspension).slice(0, 5),
      terms: termsRes.data || [],
    });
  } catch (error) {
    console.error('Director overview error:', error);
    return NextResponse.json({ error: 'Could not load the overview.' }, { status: 500 });
  }
}
