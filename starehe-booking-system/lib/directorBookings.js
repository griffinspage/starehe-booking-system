// lib/directorBookings.js
// Builds the Director's simplified view of every club-function booking.
// Service-role client only; callers must have checked the Director role.

import { APPROVAL_CHAIN, ROLE_LABELS, progressLine, waitingOn } from '@/utils/approvalStages';
import { fetchAll } from '@/lib/director';
import { activeBookingSuspensions, activeClubSuspensions } from '@/lib/suspensions';
import { realPatronName } from '@/utils/patronName';

const unique = (list) => [...new Set(list.filter(Boolean))];

function chunk(list, size = 200) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Rows from `table` whose `column` is in ids, fetched in chunks (URL length). */
async function inChunks(admin, table, select, column, ids) {
  const rows = [];
  for (const part of chunk(unique(ids))) {
    const { data, error } = await admin.from(table).select(select).in(column, part);
    if (error) throw error;
    rows.push(...(data || []));
  }
  return rows;
}

export function isRequisitionSubmitted(req) {
  return Boolean(req && (req.submitted_at || ['submitted', 'locked', 'approved'].includes(req.status)));
}

/** One-line description of where a booking stands. */
export function describeStage(booking, chain, submitted) {
  if (booking.status === 'approved') return { key: 'approved', label: 'Fully approved' };
  if (booking.status === 'completed') return { key: 'completed', label: 'Completed' };
  if (booking.status === 'cancelled') return { key: 'cancelled', label: 'Cancelled' };
  if (booking.status === 'rejected') {
    const at = chain.find((c) => c.decision === 'rejected');
    return { key: 'rejected', label: at ? `Rejected by ${ROLE_LABELS[at.role]}` : 'Rejected' };
  }
  if (!submitted) return { key: 'draft', label: 'Draft — requisition not yet submitted' };
  // Everyone who can sign right now (several Senior Masters at once in parallel mode)
  const roles = waitingOn(chain);
  return roles.length
    ? { key: 'in_approval', label: progressLine(chain), role: roles[0], roles }
    : { key: 'in_approval', label: 'Awaiting final processing', roles: [] };
}

export async function listDirectorBookings(admin) {
  const bookings = await fetchAll(() =>
    admin
      .from('bookings')
      .select('id, booking_number, function_name, booking_date, venue, purpose, status, expected_students, club_patron_id, created_at')
      .eq('booking_type', 'club_function')
      .order('created_at', { ascending: false })
  );
  const ids = bookings.map((b) => b.id);
  if (ids.length === 0) return [];

  const [approvals, requisitions, lists, patrons, patronRows, suspensions, clubSuspensions] = await Promise.all([
    inChunks(admin, 'approvals', 'booking_id, approver_role, decision, decided_at', 'booking_id', ids),
    inChunks(admin, 'requisitions', 'booking_id, status, submitted_at', 'booking_id', ids),
    inChunks(admin, 'master_lists', 'booking_id, club_name, function_name, function_date, venue', 'booking_id', ids),
    inChunks(admin, 'users', 'id, full_name, club_name', 'id', bookings.map((b) => b.club_patron_id)),
    inChunks(admin, 'club_patrons', 'id, patron_name', 'id', bookings.map((b) => b.club_patron_id)),
    activeBookingSuspensions(admin, null),
    activeClubSuspensions(admin, null),
  ]);

  const approvalsBy = new Map();
  for (const a of approvals) {
    if (!approvalsBy.has(a.booking_id)) approvalsBy.set(a.booking_id, []);
    approvalsBy.get(a.booking_id).push(a);
  }
  const reqBy = new Map(requisitions.map((r) => [r.booking_id, r]));
  const listBy = new Map(lists.map((l) => [l.booking_id, l]));
  const patronBy = new Map(patrons.map((p) => [p.id, p]));
  const patronNameBy = new Map(patronRows.map((p) => [p.id, p.patron_name]));

  return bookings.map((b) => {
    const rows = approvalsBy.get(b.id) || [];
    const chain = APPROVAL_CHAIN.map((role) => {
      const row = rows.find((r) => r.approver_role === role);
      return { role, decision: row?.decision || 'pending', decidedAt: row?.decided_at || null };
    });
    const req = reqBy.get(b.id);
    const submitted = isRequisitionSubmitted(req);
    const ml = listBy.get(b.id);
    const patron = patronBy.get(b.club_patron_id);
    const suspension = suspensions.get(b.id) || null;

    return {
      bookingId: b.id,
      bookingNumber: b.booking_number,
      functionName: ml?.function_name || b.function_name || 'Club function',
      clubName: ml?.club_name || patron?.club_name || 'Club',
      patronId: b.club_patron_id,
      patronName: realPatronName({ patronName: patronNameBy.get(b.club_patron_id), fullName: patron?.full_name, clubName: patron?.club_name }),
      functionDate: ml?.function_date || b.booking_date,
      venue: ml?.venue || b.venue,
      expectedStudents: b.expected_students,
      createdAt: b.created_at,
      submittedAt: req?.submitted_at || null,
      status: b.status,
      stage: describeStage(b, chain, submitted),
      signed: chain.filter((c) => c.decision === 'approved').length,
      chain,
      suspension,
      clubSuspended: clubSuspensions.has(b.club_patron_id),
    };
  });
}
