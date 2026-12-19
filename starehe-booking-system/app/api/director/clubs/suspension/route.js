export const dynamic = 'force-dynamic';

// app/api/director/clubs/suspension/route.js
// POST { patronId, action: 'suspend', note }   — note is shown to the patron
// POST { patronId, action: 'reinstate', note? }
//
// A suspended club's patron can still sign in and see their bookings, but
// cannot create bookings or submit requisitions (checked in those routes and
// by database triggers). Bookings already in the approval chain are not
// touched — the Director can suspend those individually.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireDirector, cleanText } from '@/lib/director';
import { activeClubSuspensions, notify } from '@/lib/suspensions';

export async function POST(request) {
  const auth = await requireDirector();
  if (auth.response) return auth.response;

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  }
  const { patronId, action } = body || {};
  if (!patronId || !['suspend', 'reinstate'].includes(action)) {
    return NextResponse.json({ error: 'patronId and a valid action are required.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data: patron } = await admin.from('users').select('id, role, club_name').eq('id', patronId).maybeSingle();
  if (!patron || patron.role !== 'club_patron') {
    return NextResponse.json({ error: 'Club not found.' }, { status: 404 });
  }
  const clubName = patron.club_name || 'your club';
  const active = (await activeClubSuspensions(admin, [patronId])).get(patronId);

  try {
    if (action === 'suspend') {
      const note = cleanText(body.note, { min: 3, max: 1000 });
      if (!note) {
        return NextResponse.json({ error: 'Write a note for the patron (3–1000 characters).' }, { status: 400 });
      }
      if (active) return NextResponse.json({ error: 'This club is already suspended.' }, { status: 409 });

      const { data: row, error } = await admin
        .from('club_suspensions')
        .insert({ patron_id: patronId, note, suspended_by: auth.user.id })
        .select('id, suspended_at')
        .single();
      if (error) {
        if (error.code === '23505') return NextResponse.json({ error: 'This club is already suspended.' }, { status: 409 });
        throw error;
      }

      await notify(admin, [
        {
          user_id: patronId,
          type: 'club_suspended',
          title: 'Club suspended by the Director',
          message: `The Director has suspended ${clubName}. New bookings are paused. Director's note: ${note}`,
        },
      ]);
      return NextResponse.json({ suspension: { id: row.id, note, suspendedAt: row.suspended_at } });
    }

    // reinstate
    if (!active) return NextResponse.json({ error: 'This club is not suspended.' }, { status: 409 });
    const note = body.note ? cleanText(body.note, { min: 1, max: 1000 }) : null;
    if (body.note && !note) return NextResponse.json({ error: 'The note can be at most 1000 characters.' }, { status: 400 });

    const { data: lifted, error } = await admin
      .from('club_suspensions')
      .update({ lifted_at: new Date().toISOString(), lifted_by: auth.user.id, lift_note: note })
      .eq('id', active.id)
      .is('lifted_at', null)
      .select('id');
    if (error) throw error;
    if (!lifted?.length) return NextResponse.json({ error: 'This club is not suspended.' }, { status: 409 });

    await notify(admin, [
      {
        user_id: patronId,
        type: 'club_reinstated',
        title: 'Club reinstated',
        message: `The Director has reinstated ${clubName}. You can book resources again.${note ? ` Note: ${note}` : ''}`,
      },
    ]);
    return NextResponse.json({ suspension: null });
  } catch (error) {
    console.error('Club suspension error:', error);
    return NextResponse.json({ error: 'Could not update the club.' }, { status: 500 });
  }
}
