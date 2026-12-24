export const dynamic = 'force-dynamic';

// app/api/requisition/route.js
// GET  ?bookingId — the requisition (if any) plus the values auto-filled
//                   from the master list (student count, departure time).
// POST            — upsert the requisition tied to a booking.
//
// Number of students and departure time are NOT taken from the client:
// they always come from the master list, so the two documents can't
// disagree. The patron only supplies the return time.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { firstRoles } from '@/utils/approvalStages';
import { ownClubSuspension, CLUB_SUSPENDED_MESSAGE } from '@/lib/suspensions';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

/** Master-list values the requisition mirrors. RLS scopes this to the caller. */
async function loadAutofill(supabase, bookingId) {
  const { data: masterList } = await supabase
    .from('master_lists')
    .select('id, departure_time, function_time')
    .eq('booking_id', bookingId)
    .maybeSingle();

  if (!masterList) return { masterListId: null, studentCount: 0, departureTime: null };

  const { count } = await supabase
    .from('master_list_students')
    .select('id', { count: 'exact', head: true })
    .eq('master_list_id', masterList.id);

  return {
    masterListId: masterList.id,
    studentCount: count || 0,
    departureTime: masterList.departure_time || masterList.function_time || null,
  };
}

export async function GET(request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const bookingId = new URL(request.url).searchParams.get('bookingId');
  if (!bookingId) {
    return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });
  }

  const [{ data: requisition }, autofill] = await Promise.all([
    supabase.from('requisitions').select('*').eq('booking_id', bookingId).maybeSingle(),
    loadAutofill(supabase, bookingId),
  ]);

  return NextResponse.json({
    requisition,
    autofill: { studentCount: autofill.studentCount, departureTime: autofill.departureTime },
  });
}

export async function POST(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: 'You must be logged in.' }, { status: 401 });
    }

    const body = await request.json();
    const { bookingId, submit, ...fields } = body;

    if (!bookingId) {
      return NextResponse.json({ error: 'bookingId is required.' }, { status: 400 });
    }

    const returnTime = fields.returnTime || null;
    if (returnTime && !TIME_RE.test(returnTime)) {
      return NextResponse.json({ error: 'Return time is not a valid time.' }, { status: 400 });
    }

    const autofill = await loadAutofill(supabase, bookingId);

    if (submit) {
      const missing = [];
      if (!autofill.masterListId) missing.push('save the master list');
      else {
        if (autofill.studentCount === 0) missing.push('add students to the master list');
        if (!autofill.departureTime) missing.push('set the departure time on the master list');
      }
      if (!returnTime) missing.push('choose a return time');
      if (!String(fields.requirementsDescription || '').trim()) missing.push('describe your requirements');
      if (missing.length > 0) {
        return NextResponse.json({ error: `Before submitting, please ${missing.join(', ')}.` }, { status: 400 });
      }
    }

    const { data: existing } = await supabase
      .from('requisitions')
      .select('id, status, submitted_at')
      .eq('booking_id', bookingId)
      .maybeSingle();

    const alreadySubmitted = existing?.status === 'submitted';

    // A club suspended by the Director cannot send new requests into the
    // approval chain (also enforced by a DB trigger). Drafts can still be saved.
    if (submit && !alreadySubmitted && (await ownClubSuspension(supabase, user.id))) {
      return NextResponse.json({ error: CLUB_SUSPENDED_MESSAGE, clubSuspended: true }, { status: 403 });
    }

    const payload = {
      booking_id: bookingId,
      master_list_id: autofill.masterListId,
      needs_bus: !!fields.needsBus,
      needs_food: !!fields.needsFood,
      needs_water: !!fields.needsWater,
      needs_projector: !!fields.needsProjector,
      needs_computer_lab: !!fields.needsComputerLab,
      needs_sound_system: !!fields.needsSoundSystem,
      needs_microphone: !!fields.needsMicrophone,
      needs_other: !!fields.needsOther,
      other_description: fields.needsOther ? fields.otherDescription || null : null,
      requirements_description: fields.requirementsDescription || null,
      estimated_students: autofill.studentCount || null,
      departure_time: autofill.departureTime,
      return_time: returnTime,
      special_notes: fields.specialNotes || null,
      // Saving changes to a submitted requisition must not pull it back out
      // of the approvers' queue.
      status: submit || alreadySubmitted ? 'submitted' : 'draft',
      submitted_at: alreadySubmitted
        ? existing.submitted_at || new Date().toISOString()
        : submit
        ? new Date().toISOString()
        : null,
    };

    let requisition;
    if (existing) {
      const { data, error } = await supabase
        .from('requisitions')
        .update(payload)
        .eq('id', existing.id)
        .select()
        .single();
      if (error) throw error;
      requisition = data;
    } else {
      const { data, error } = await supabase.from('requisitions').insert(payload).select().single();
      if (error) throw error;
      requisition = data;
    }

    // First submission → the booking enters the approval chain; notify every
    // approver who can sign straight away (SM1–SM4 together in parallel mode).
    // Patrons can't read other users or write their notifications under RLS,
    // so this system step uses the service-role client.
    if (submit && !alreadySubmitted) {
      const admin = createAdminClient();
      const [{ data: firstUsers }, { data: ml }] = await Promise.all([
        admin.from('users').select('id').in('role', firstRoles()),
        admin.from('master_lists').select('function_name, club_name').eq('booking_id', bookingId).maybeSingle(),
      ]);
      const what = ml?.function_name ? `"${ml.function_name}"${ml.club_name ? ` from ${ml.club_name}` : ''}` : 'A new club function';

      if (firstUsers && firstUsers.length > 0) {
        await admin.from('notifications').insert(
          firstUsers.map((u) => ({
            user_id: u.id,
            booking_id: bookingId,
            type: 'pending_approval',
            title: 'New request in your queue',
            message: `${what} has been submitted and is ready for your signature.`,
          }))
        );
      }
    }

    return NextResponse.json({ requisition }, { status: 200 });
  } catch (error) {
    console.error('Requisition save error:', error);
    return NextResponse.json({ error: 'Could not save the requisition form.' }, { status: 500 });
  }
}
