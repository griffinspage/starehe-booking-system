export const dynamic = 'force-dynamic';

// app/api/patron/club-status/route.js
// GET — whether the logged-in patron's club is suspended by the Director,
// with the Director's note. Uses the patron's own session (RLS: own rows).

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { ownClubSuspension } from '@/lib/suspensions';

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const suspension = await ownClubSuspension(supabase, user.id);
  return NextResponse.json({ suspended: Boolean(suspension), suspension });
}
