export const dynamic = 'force-dynamic';

// app/api/director/bookings/route.js
// GET — every club-function booking, simplified for the Director: club,
// function, dates, where it is in the SM1 → Welfare chain, and any active
// Director suspension. Full details come from /api/approvals/review.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireDirector } from '@/lib/director';
import { listDirectorBookings } from '@/lib/directorBookings';

export async function GET() {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  try {
    const bookings = await listDirectorBookings(createAdminClient());
    return NextResponse.json({ bookings });
  } catch (error) {
    console.error('Director bookings error:', error);
    return NextResponse.json({ error: 'Could not load bookings.' }, { status: 500 });
  }
}
