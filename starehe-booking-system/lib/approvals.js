// lib/approvals.js
// Server-only helpers shared by the approver portal routes.
// All reads use the service-role client — callers must have verified the
// user's approver role first (see requireRole in lib/auth.js).

import { canSign, chainRoles, prerequisitesFor, waitingOn } from '@/utils/approvalStages';
import { activeBookingSuspensions } from '@/lib/suspensions';
import { studentCounts } from '@/lib/studentCounts';

export const REQUISITION_ITEMS = [
  ['needs_bus', 'Bus'],
  ['needs_food', 'Food'],
  ['needs_water', 'Water'],
  ['needs_projector', 'Projector'],
  ['needs_computer_lab', 'Computer Lab'],
  ['needs_sound_system', 'Sound System'],
  ['needs_microphone', 'Microphone'],
  ['needs_other', 'Other'],
];

const unique = (list) => [...new Set(list.filter(Boolean))];

function byKey(rows, key) {
  const map = new Map();
  for (const r of rows || []) map.set(r[key], r);
  return map;
}

function groupBy(rows, key) {
  const map = new Map();
  for (const r of rows || []) {
    if (!map.has(r[key])) map.set(r[key], []);
    map.get(r[key]).push(r);
  }
  return map;
}

/**
 * Pending work for a role.
 *   actionable — the requisition is submitted AND every stage this role
 *                depends on has approved (see prerequisitesFor: in parallel
 *                mode SM1–SM4 can always sign; Welfare needs all four)
 *   upstream   — submitted, but still waiting on a stage this role depends on
 * Bookings the Director has suspended are left out of both lists (they are
 * listed separately by getSuspendedBookings) until the suspension is lifted.
 * A booking only enters the chain once the patron submits the requisition
 * (that is also when SM1 is notified), so drafts never reach approvers.
 *
 * Pass { details: false } when only the counts are needed (sidebar badge):
 * the patron and student-count lookups for each card are then skipped.
 */
export async function getRoleQueue(admin, role, { details = true } = {}) {

  const { data: mine, error } = await admin
    .from('approvals')
    .select(
      'id, booking_id, sequence_order, created_at, bookings(id, booking_number, function_name, booking_date, venue, purpose, status, created_at, club_patron_id, expected_students)'
    )
    .eq('approver_role', role)
    .eq('decision', 'pending');

  if (error) throw error;

  const pendingRows = (mine || []).filter((a) => a.bookings && a.bookings.status === 'pending');
  const bookingIds = unique(pendingRows.map((a) => a.booking_id));
  if (bookingIds.length === 0) return { actionable: [], upstream: [] };

  // One round trip for everything the queue needs (suspensions included,
  // instead of waiting for them first).
  const [suspensions, chainRes, reqRes, mlRes] = await Promise.all([
    activeBookingSuspensions(admin, bookingIds),
    admin
      .from('approvals')
      .select('booking_id, approver_role, sequence_order, decision, decided_at, comment')
      .in('booking_id', bookingIds),
    admin.from('requisitions').select('*').in('booking_id', bookingIds),
    admin
      .from('master_lists')
      .select('id, booking_id, club_name, function_name, function_date, departure_time, function_time, venue, teacher_in_charge')
      .in('booking_id', bookingIds),
  ]);
  if (chainRes.error) throw chainRes.error;
  if (reqRes.error) throw reqRes.error;
  if (mlRes.error) throw mlRes.error;

  const chainByBooking = groupBy(chainRes.data, 'booking_id');
  const reqByBooking = byKey(reqRes.data, 'booking_id');
  const mlByBooking = byKey(mlRes.data, 'booking_id');

  const actionableRows = [];
  const upstream = [];

  const open = pendingRows.filter((a) => !suspensions.has(a.booking_id));
  for (const a of open) {
    const req = reqByBooking.get(a.booking_id);
    if (!req || req.status !== 'submitted') continue;

    const rows = chainByBooking.get(a.booking_id) || [];
    const chain = chainRoles(rows).map((r) => ({ role: r, decision: rows.find((c) => c.approver_role === r)?.decision || 'pending' }));

    if (canSign(role, chain)) actionableRows.push(a);
    else upstream.push(a);
  }

  if (!details) return { actionable: actionableRows, upstream };

  // Extra detail only for the cards the approver will actually see.
  const patronIds = unique(actionableRows.map((a) => a.bookings.club_patron_id));
  const mlIds = unique(actionableRows.map((a) => mlByBooking.get(a.booking_id)?.id));

  const [patronRes, counts] = await Promise.all([
    patronIds.length
      ? admin.from('club_patrons').select('id, club_name, patron_name, phone_number').in('id', patronIds)
      : Promise.resolve({ data: [] }),
    studentCounts(admin, mlIds), // one call for every card
  ]);
  const patronById = byKey(patronRes.data, 'id');

  const actionable = actionableRows.map((a) => {
    const b = a.bookings;
    const ml = mlByBooking.get(a.booking_id);
    const req = reqByBooking.get(a.booking_id);
    const patron = patronById.get(b.club_patron_id);
    const chain = chainByBooking.get(a.booking_id) || [];
    const submittedAt = req.submitted_at || req.updated_at || req.created_at;
    // It reached this approver when the last stage it depended on signed
    // (or, with no prerequisites, when the patron submitted it).
    const unlockedAt = chain
      .filter((c) => prerequisitesFor(role).includes(c.approver_role) && c.decided_at)
      .map((c) => c.decided_at)
      .sort()
      .pop();
    const steps = chainRoles(chain).map((r) => {
      const step = chain.find((c) => c.approver_role === r);
      return { role: r, decision: step?.decision || 'pending', decidedAt: step?.decided_at || null };
    });

    return {
      approvalId: a.id,
      bookingId: b.id,
      bookingNumber: b.booking_number,
      functionName: ml?.function_name || b.function_name,
      clubName: ml?.club_name || patron?.club_name || 'Club',
      patronName: patron?.patron_name || null,
      patronPhone: patron?.phone_number || null,
      venue: ml?.venue || b.venue,
      purpose: b.purpose,
      functionDate: ml?.function_date || b.booking_date,
      departureTime: req.departure_time || ml?.departure_time || ml?.function_time || null,
      returnTime: req.return_time || null,
      studentCount: ml ? counts.get(ml.id)?.total ?? 0 : 0,
      resources: REQUISITION_ITEMS.filter(([key]) => req[key]).map(([, label]) => label),
      submittedAt,
      // How long it has been sitting with this approver
      waitingSince: unlockedAt || submittedAt,
      chain: steps,
      // Who else can still sign right now (so approvers see each other's progress)
      othersWaiting: waitingOn(steps).filter((r) => r !== role),
    };
  });

  // Most urgent first: soonest function, then longest waiting.
  actionable.sort(
    (x, y) =>
      String(x.functionDate || '9999').localeCompare(String(y.functionDate || '9999')) ||
      String(x.waitingSince || '').localeCompare(String(y.waitingSince || ''))
  );

  return { actionable, upstream };
}

/**
 * Every booking the Director currently has suspended (pending or approved),
 * for all approvers — whether or not it has reached their stage yet.
 */
export async function getSuspendedBookings(admin) {
  const suspensions = await activeBookingSuspensions(admin);
  const ids = [...suspensions.keys()];
  if (ids.length === 0) return [];

  const [bookingsRes, chainRes, mlRes] = await Promise.all([
    admin
      .from('bookings')
      .select('id, booking_number, function_name, booking_date, venue, status, club_patron_id')
      .in('id', ids)
      .in('status', ['pending', 'approved']),
    admin.from('approvals').select('booking_id, approver_role, decision').in('booking_id', ids),
    admin.from('master_lists').select('booking_id, club_name, function_name, function_date, venue').in('booking_id', ids),
  ]);
  if (bookingsRes.error) throw bookingsRes.error;

  const chainByBooking = groupBy(chainRes.data, 'booking_id');
  const mlByBooking = byKey(mlRes.data, 'booking_id');

  return (bookingsRes.data || [])
    .map((b) => {
      const ml = mlByBooking.get(b.id);
      const chain = chainByBooking.get(b.id) || [];
      const s = suspensions.get(b.id);
      return {
        bookingId: b.id,
        bookingNumber: b.booking_number,
        functionName: ml?.function_name || b.function_name,
        clubName: ml?.club_name || 'Club',
        venue: ml?.venue || b.venue,
        functionDate: ml?.function_date || b.booking_date,
        status: b.status,
        reason: s.reason,
        suspendedAt: s.suspendedAt,
        suspendedBy: s.suspendedBy,
        chain: chainRoles(chain).map((r) => ({
          role: r,
          decision: chain.find((c) => c.approver_role === r)?.decision || 'pending',
        })),
      };
    })
    .sort((x, y) => String(y.suspendedAt).localeCompare(String(x.suspendedAt)));
}
