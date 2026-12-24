// app/api/admin/stats/route.js
// GET — aggregate counts for the admin overview dashboard.
// Uses the service-role client since this reads across every user's data,
// which normal RLS policies intentionally don't allow for non-admins.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single();
    if (profile?.role !== 'admin') {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }

    const admin = createAdminClient();

    // Bookings are COUNTED by the database (no rows downloaded). Downloading
    // them was slow and stopped at 1,000 rows, so totals went wrong after that.
    const countBookings = (status) => {
      let q = admin.from('bookings').select('id', { count: 'exact', head: true });
      if (status) q = q.eq('status', status);
      return q;
    };

    const [
      { count: totalUsers, error: usersError },
      { count: totalClubs, error: clubsError },
      { data: resources, error: resourcesError },
      { count: pendingReturns, error: maintenanceError },
      ...bookingResults
    ] = await Promise.all([
      admin.from('users').select('id', { count: 'exact', head: true }),
      admin.from('club_patrons').select('id', { count: 'exact', head: true }),
      admin.from('resources').select('resource_type, status'),
      admin.from('resources').select('id', { count: 'exact', head: true }).eq('status', 'maintenance'),
      countBookings(null),
      countBookings('pending'),
      countBookings('approved'),
      countBookings('rejected'),
      countBookings('completed'),
    ]);

    // Surface the FIRST real Postgres/Supabase error instead of silently
    // treating missing/broken tables as "zero results".
    const firstError =
      usersError || clubsError || resourcesError || maintenanceError || bookingResults.find((r) => r.error)?.error;
    if (firstError) {
      console.error('Admin stats query error:', firstError);
      return NextResponse.json({ error: 'Could not load the overview. Please refresh.' }, { status: 500 });
    }

    const [total, pending, approved, rejected, completed] = bookingResults.map((r) => r.count || 0);
    const bookingCounts = { total, pending, approved, rejected, completed };

    const resourceCounts = {
      total: resources?.length || 0,
      available: resources?.filter((r) => r.status === 'available').length || 0,
      booked: resources?.filter((r) => r.status === 'booked' || r.status === 'in_use').length || 0,
      maintenance: resources?.filter((r) => r.status === 'maintenance').length || 0,
    };

    return NextResponse.json({
      totalUsers: totalUsers || 0,
      totalClubs: totalClubs || 0,
      bookingCounts,
      resourceCounts,
      pendingMaintenance: pendingReturns || 0,
    });
  } catch (error) {
    // This is the block that was missing — it's what was letting the crash
    // through as an empty 500 with no message at all.
    console.error('Admin stats route crashed:', error);
    return NextResponse.json({ error: 'Could not load the overview. Please refresh.' }, { status: 500 });
  }
}