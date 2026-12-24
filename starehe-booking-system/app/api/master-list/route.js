export const dynamic = 'force-dynamic';

// app/api/master-list/route.js
// POST — creates or updates the master list header for a booking (upsert on booking_id).
// GET  — fetches the master list (+ its student rows) for a given bookingId.

import { NextResponse } from 'next/server';
import { documentsMessage, publicBooking } from '@/lib/publicMessages';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { isMissingSchema } from '@/lib/documents';
import { resolveTemplateSnapshot } from '@/lib/masterListTemplates';
import { normalizeColumns } from '@/utils/masterListColumns';
import { layoutOfMasterList, normalizeTemplateData } from '@/utils/masterListTemplates';
import { realPatronName } from '@/utils/patronName';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

export async function GET(request) {
  const supabase = await createClient();
  const { searchParams } = new URL(request.url);
  const bookingId = searchParams.get('bookingId');

  if (!bookingId) {
    return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });
  }

  const [bookingResult, masterResult] = await Promise.all([
  supabase
    .from('bookings')
    .select('*')
    .eq('id', bookingId)
    .single(),

  // Students come back inside the same request (no second round trip)
  supabase
    .from('master_lists')
    .select('*, master_list_students(*)')
    .eq('booking_id', bookingId)
    .order('row_number', { ascending: true, referencedTable: 'master_list_students' })
    .maybeSingle(),
]);

  const booking = bookingResult.data;
  const { master_list_students: nested, ...masterFields } = masterResult.data || {};
  const masterList = masterResult.data ? masterFields : null;
  const students = (nested || []).slice().sort((a, b) => (a.row_number ?? 0) - (b.row_number ?? 0));

  // The patron's own name, used to pre-fill "Teacher in Charge" on a new list
  let patronName = null;
  if (booking?.club_patron_id) {
    const [{ data: u }, { data: cp }] = await Promise.all([
      supabase.from('users').select('full_name, club_name').eq('id', booking.club_patron_id).maybeSingle(),
      supabase.from('club_patrons').select('patron_name').eq('id', booking.club_patron_id).maybeSingle(),
    ]);
    patronName = realPatronName({ patronName: cp?.patron_name, fullName: u?.full_name, clubName: u?.club_name });
  }

  // The layout this list prints with (custom templates: the saved copy).
  const layout = masterList?.template_key ? layoutOfMasterList(masterList) : null;

  return NextResponse.json({ booking: publicBooking(booking), masterList, students, patronName, layout });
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
    const {
      bookingId,
      functionName,
      clubName,
      venue,
      functionDate,
      departureTime,
      teacherInCharge,
      purpose,
      columnConfig,
      templateKey,
      templateData,
      submit,
    } = body;

    if (!bookingId || !functionName || !clubName || !functionDate) {
      return NextResponse.json({ error: 'Missing required master list fields.' }, { status: 400 });
    }

    if (departureTime && !TIME_RE.test(departureTime)) {
      return NextResponse.json({ error: 'Departure time is not a valid time.' }, { status: 400 });
    }

    const { data: existing } = await supabase
      .from('master_lists')
      .select('*')
      .eq('booking_id', bookingId)
      .maybeSingle();

    // Check the chosen form template before saving anything.
    let snapshot = null;
    if (templateKey) {
      const resolved = await resolveTemplateSnapshot(supabase, templateKey, { currentKey: existing?.template_key });
      if (resolved.error) {
        if (resolved.cause) console.error('Template check error:', resolved.cause);
        return NextResponse.json({ error: resolved.error }, { status: 400 });
      }
      snapshot = resolved.snapshot;
    }

    const payload = {
      booking_id: bookingId,
      function_name: functionName,
      club_name: clubName,
      venue,
      function_date: functionDate,
      departure_time: departureTime || null,
      teacher_in_charge: teacherInCharge,
      purpose,
      column_config: normalizeColumns(columnConfig),
      status: submit ? 'submitted' : 'draft',
    };

    let masterList;
    if (existing) {
      const { data, error } = await supabase
        .from('master_lists')
        .update(payload)
        .eq('id', existing.id)
        .select()
        .single();
      if (error) throw error;
      masterList = data;
    } else {
      const { data, error } = await supabase.from('master_lists').insert(payload).select().single();
      if (error) throw error;
      masterList = data;
    }

    // The template is written by the server only (row-level security above
    // has already confirmed this is the patron's own list).
    let templateSaved = true;
    if (snapshot) {
      const fields = {
        template_key: snapshot.key,
        template: snapshot,
        template_data: normalizeTemplateData(layoutOfMasterList({ template: snapshot }), templateData),
      };
      const { error: templateError } = await createAdminClient()
        .from('master_lists')
        .update(fields)
        .eq('id', masterList.id);
      if (templateError) {
        templateSaved = false;
        console.error('Master list template save error:', templateError);
        if (!isMissingSchema(templateError)) {
          return NextResponse.json({ error: 'Could not save the form template.' }, { status: 500 });
        }
      } else {
        masterList = { ...masterList, ...fields };
      }
    }

    return NextResponse.json({ masterList, templateSaved }, { status: 200 });
  } catch (error) {
    console.error('Master list save error:', error);
    return NextResponse.json({ error: 'Could not save the master list.' }, { status: 500 });
  }
}
