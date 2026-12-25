export const dynamic = 'force-dynamic';

// app/api/master-list/students/flag/route.js
// PATCH { studentId, flagType, comment } — an approver marks (or clears) a
// student as flagged for academic or disciplinary reasons. The student row
// itself is never removed; this just annotates it. flagType is one of
// 'academic', 'discipline', or null to clear an existing flag.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { activeBookingSuspensions } from '@/lib/suspensions';

const APPROVER_ROLES = ['sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'principal', 'director', 'admin'];

export async function PATCH(request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return NextResponse.json({ error: 'Not authenticated' }, { status: 401 });

  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single();
  if (!APPROVER_ROLES.includes(profile?.role)) {
    return NextResponse.json({ error: 'Only approvers can flag students.' }, { status: 403 });
  }

  const { studentId, flagType, comment } = await request.json();

  if (!studentId) {
    return NextResponse.json({ error: 'studentId is required' }, { status: 400 });
  }
  if (flagType && !['academic', 'discipline'].includes(flagType)) {
    return NextResponse.json({ error: 'flagType must be "academic", "discipline", or null.' }, { status: 400 });
  }

  const updates = flagType
    ? {
        flag_type: flagType,
        flagged_by: user.id,
        flagged_by_role: profile.role,
        flag_comment: comment || null,
        flagged_at: new Date().toISOString(),
      }
    : {
        // Clearing a flag wipes all the associated metadata too
        flag_type: null,
        flagged_by: null,
        flagged_by_role: null,
        flag_comment: null,
        flagged_at: null,
      };

  const adminSupabase = createAdminClient();

  // Flags may only change while the booking is still going through approval
  // (an approved PDF must keep matching the stored list).
  const { data: owner } = await adminSupabase
    .from('master_list_students')
    .select('id, master_lists(booking_id, bookings(status))')
    .eq('id', studentId)
    .maybeSingle();

  if (!owner) return NextResponse.json({ error: 'Student not found.' }, { status: 404 });

  const bookingStatus = owner.master_lists?.bookings?.status;
  if (bookingStatus !== 'pending') {
    return NextResponse.json(
      { error: `This booking is already ${bookingStatus || 'closed'}; flags can no longer be changed.` },
      { status: 409 }
    );
  }

  const bookingId = owner.master_lists?.booking_id;
  if (bookingId && (await activeBookingSuspensions(adminSupabase, [bookingId])).has(bookingId)) {
    return NextResponse.json(
      { error: 'This booking has been suspended by the Director; flags can no longer be changed.' },
      { status: 409 }
    );
  }

  const { data, error } = await adminSupabase
    .from('master_list_students')
    .update(updates)
    .eq('id', studentId)
    .select()
    .single();

  if (error) {
    console.error('master-list/students/flag:', error);
    return NextResponse.json({ error: 'Could not save the flag.' }, { status: 500 });
  }

  return NextResponse.json({ student: data });
}