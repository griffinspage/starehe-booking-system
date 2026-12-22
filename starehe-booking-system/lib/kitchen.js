// lib/kitchen.js
// Server-only helpers for the Kitchen Department portal.
//
// The kitchen sees what it needs to feed a function: the requisition, the
// number of students going, departure and return times, the venue, the
// patron's contact and special notes. It never receives student names or
// the master list itself.

import { fetchAll } from '@/lib/director';
import { activeBookingSuspensions } from '@/lib/suspensions';

export const KITCHEN_SETUP_MESSAGE =
  "The Kitchen Department isn't set up yet. Ask the administrator to run database migration 05.";

/** Turns kitchen_orders rows into what the kitchen screens show. */
export async function describeOrders(admin, orders) {
  if (!orders.length) return [];
  const bookingIds = orders.map((o) => o.booking_id);

  const [{ data: bookings }, { data: lists }, { data: requisitions }, { data: welfare }] = await Promise.all([
    admin.from('bookings').select('id, booking_number, function_name, booking_date, venue, status, club_patron_id').in('id', bookingIds),
    admin
      .from('master_lists')
      .select('id, booking_id, function_name, club_name, venue, function_date, departure_time, return_time, teacher_in_charge, purpose')
      .in('booking_id', bookingIds),
    admin.from('requisitions').select('*').in('booking_id', bookingIds),
    admin
      .from('approvals')
      .select('booking_id, decided_at, approver_id')
      .in('booking_id', bookingIds)
      .eq('approver_role', 'welfare_head'),
  ]);

  const listIds = (lists || []).map((l) => l.id);
  const studentRows = listIds.length
    ? await fetchAll(() => admin.from('master_list_students').select('master_list_id, flag_type').in('master_list_id', listIds))
    : [];
  const counts = new Map();
  for (const s of studentRows) {
    const c = counts.get(s.master_list_id) || { total: 0, flagged: 0 };
    c.total += 1;
    if (s.flag_type) c.flagged += 1;
    counts.set(s.master_list_id, c);
  }

  const patronIds = [...new Set((bookings || []).map((b) => b.club_patron_id).filter(Boolean))];
  const peopleIds = [...new Set(orders.map((o) => o.cleared_by).filter(Boolean))];
  const [{ data: patrons }, { data: people }, suspensions] = await Promise.all([
    patronIds.length
      ? admin.from('club_patrons').select('id, club_name, patron_name, phone_number').in('id', patronIds)
      : Promise.resolve({ data: [] }),
    peopleIds.length ? admin.from('users').select('id, full_name, email').in('id', peopleIds) : Promise.resolve({ data: [] }),
    activeBookingSuspensions(admin, bookingIds),
  ]);

  const byBooking = (rows) => new Map((rows || []).map((r) => [r.booking_id ?? r.id, r]));
  const bookingOf = byBooking(bookings);
  const listOf = byBooking(lists);
  const reqOf = byBooking(requisitions);
  const welfareOf = byBooking(welfare);
  const patronOf = new Map((patrons || []).map((p) => [p.id, p]));
  const nameOf = new Map((people || []).map((p) => [p.id, p.full_name || p.email]));

  return orders.map((o) => {
    const b = bookingOf.get(o.booking_id) || {};
    const l = listOf.get(o.booking_id) || {};
    const r = reqOf.get(o.booking_id) || {};
    const p = patronOf.get(b.club_patron_id) || {};
    const c = counts.get(l.id) || { total: 0, flagged: 0 };
    const suspension = suspensions.get(o.booking_id);
    return {
      orderId: o.id,
      bookingId: o.booking_id,
      status: o.status,
      sentAt: o.sent_at,
      clearedAt: o.cleared_at,
      clearedBy: nameOf.get(o.cleared_by) || null,
      kitchenNote: o.kitchen_note || null,
      pdfStatus: o.pdf_status || null,
      pdfError: o.pdf_error || null,
      bookingNumber: b.booking_number,
      functionName: l.function_name || b.function_name,
      clubName: l.club_name || p.club_name || null,
      patronName: p.patron_name || l.teacher_in_charge || null,
      patronPhone: p.phone_number || null,
      venue: l.venue || b.venue || null,
      functionDate: l.function_date || b.booking_date || null,
      departureTime: r.departure_time || l.departure_time || null,
      returnTime: r.return_time || l.return_time || null,
      purpose: l.purpose || null,
      // students allowed to go = on the list and not flagged by an approver
      studentsGoing: c.total - c.flagged,
      studentsListed: c.total,
      studentsEstimated: r.estimated_students ?? null,
      needs: {
        food: Boolean(r.needs_food),
        water: Boolean(r.needs_water),
        bus: Boolean(r.needs_bus),
        projector: Boolean(r.needs_projector),
        computerLab: Boolean(r.needs_computer_lab),
        soundSystem: Boolean(r.needs_sound_system),
        microphone: Boolean(r.needs_microphone),
        other: r.needs_other ? r.other_description || 'Other' : null,
      },
      requirements: r.requirements_description || null,
      specialNotes: r.special_notes || null,
      welfareApprovedAt: welfareOf.get(o.booking_id)?.decided_at || null,
      suspension: suspension ? { reason: suspension.reason, suspendedAt: suspension.suspendedAt } : null,
    };
  });
}
