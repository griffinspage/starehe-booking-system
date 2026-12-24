export const dynamic = 'force-dynamic';

// app/api/bookings/teacher/route.js
// POST — a teacher books a projector or computer lab (no account needed).
//
// Because anyone on the internet can reach this form, it is protected:
//   • at most 5 attempts per 10 minutes from one address
//   • at most 3 bookings per hour for one email address
//   • at most 30 teacher bookings per 10 minutes overall, so a script
//     can't quietly book out every projector
//   • a hidden spam-trap field, a body size cap and strict input limits
// The resource is claimed atomically ("only if still available"), so two
// teachers submitting at the same moment can never get the same projector.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { teacherBookingSchema } from '@/utils/validation';
import { clientIp, rateLimit } from '@/lib/rateLimit';

const MAX_BODY_BYTES = 10_000;
const PER_EMAIL_PER_HOUR = 3;
const OVERALL_PER_10_MIN = 30;

const tooMany = (message, retryAfter = 600) =>
  NextResponse.json({ error: message }, { status: 429, headers: { 'Retry-After': String(retryAfter) } });

const LABEL = { projector: 'projectors', computer_lab: 'computer laboratories' };

export async function POST(request) {
  const limit = rateLimit(`teacher:${clientIp(request)}`, { limit: 5, windowMs: 10 * 60 * 1000 });
  if (!limit.ok) {
    return tooMany('Too many booking attempts. Please wait a few minutes and try again.', limit.retryAfter);
  }

  let body;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) {
      return NextResponse.json({ error: 'The booking form is too large.' }, { status: 413 });
    }
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'The booking form could not be read.' }, { status: 400 });
  }

  // Spam trap: people never see this field, bots fill it in.
  if (body && typeof body.website === 'string' && body.website.trim() !== '') {
    return NextResponse.json({ error: 'The booking could not be accepted.' }, { status: 400 });
  }

  const parsed = teacherBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten() }, { status: 400 });
  }

  const { teacherName, department, phoneNumber, item, date, time, purpose, duration } = parsed.data;
  const email = parsed.data.email.toLowerCase();
  const supabase = createAdminClient();

  try {
    // ── Abuse checks backed by the database (shared by every server) ────
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const [byEmail, overall] = await Promise.all([
      supabase.from('teachers').select('id', { count: 'exact', head: true }).eq('email', email).gte('created_at', hourAgo),
      supabase
        .from('bookings')
        .select('id', { count: 'exact', head: true })
        .eq('booking_type', 'teacher')
        .gte('created_at', tenMinAgo),
    ]);
    if ((byEmail.count || 0) >= PER_EMAIL_PER_HOUR) {
      return tooMany('This email address has made several bookings in the last hour. Please try again later.', 3600);
    }
    if ((overall.count || 0) >= OVERALL_PER_10_MIN) {
      return tooMany('The booking form is very busy right now. Please try again in a few minutes.');
    }

    // ── 1. Claim an available resource atomically ───────────────────────
    const { data: candidates, error: listError } = await supabase
      .from('resources')
      .select('id, identifier')
      .eq('resource_type', item)
      .eq('status', 'available')
      .limit(5);
    if (listError) throw listError;

    let resource = null;
    for (const candidate of candidates || []) {
      const { data: claimed, error: claimError } = await supabase
        .from('resources')
        .update({ status: 'booked', current_holder: teacherName, issue_date: date })
        .eq('id', candidate.id)
        .eq('status', 'available') // only if nobody took it a moment ago
        .select('*')
        .maybeSingle();
      if (claimError) throw claimError;
      if (claimed) {
        resource = claimed;
        break;
      }
    }

    if (!resource) {
      return NextResponse.json({ error: `No ${LABEL[item]} are currently available.` }, { status: 409 });
    }

    const releaseResource = () =>
      supabase
        .from('resources')
        .update({ status: 'available', current_holder: null, issue_date: null })
        .eq('id', resource.id)
        .then(({ error }) => error && console.error('Teacher booking: could not release resource', error));

    // ── 2. Teacher record + booking ─────────────────────────────────────
    const { data: teacher, error: teacherError } = await supabase
      .from('teachers')
      .insert({ full_name: teacherName, department, email, phone_number: phoneNumber })
      .select('id')
      .single();
    if (teacherError) {
      await releaseResource();
      throw teacherError;
    }

    const { data: booking, error: bookingError } = await supabase
      .from('bookings')
      .insert({
        booking_type: 'teacher',
        teacher_id: teacher.id,
        resource_id: resource.id,
        resource_type: item,
        booking_date: date,
        booking_time: time,
        purpose,
        duration,
        status: 'approved', // single projector/lab bookings don't need the club approval chain
      })
      .select()
      .single();
    if (bookingError) {
      await releaseResource();
      throw bookingError;
    }

    // ── 3. Inventory trail ──────────────────────────────────────────────
    const { error: logError } = await supabase.from('inventory_logs').insert({
      resource_id: resource.id,
      booking_id: booking.id,
      action: 'issued',
      notes: `Issued to ${teacherName} (${department}) via teacher booking form.`,
    });
    if (logError) console.error('Teacher booking: inventory log failed', logError);

    return NextResponse.json(
      {
        booking: { id: booking.id, booking_number: booking.booking_number, booking_date: booking.booking_date },
        resource: { id: resource.id, identifier: resource.identifier, resource_type: resource.resource_type },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Teacher booking error:', error);
    return NextResponse.json({ error: 'Something went wrong creating the booking.' }, { status: 500 });
  }
}
