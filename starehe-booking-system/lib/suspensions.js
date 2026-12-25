// lib/suspensions.js
// Server-only helpers for Director suspensions (bookings and clubs).
// Pass the service-role client unless a comment says otherwise; callers must
// have checked the user's role first.
//
// A suspension row is "active" while lifted_at is NULL (the database allows
// at most one active row per booking / club).

import { ALL_APPROVER_ROLES } from '@/utils/approvalStages';

const unique = (list) => [...new Set((list || []).filter(Boolean))];

// Until migration 03 has been run the tables don't exist; treat that as
// "nothing suspended" so the rest of the app keeps working.
function isMissingTable(error) {
  return ['42P01', 'PGRST205'].includes(error?.code);
}

async function namesById(admin, ids) {
  const list = unique(ids);
  if (list.length === 0) return new Map();
  const { data } = await admin.from('users').select('id, full_name, email').in('id', list);
  return new Map((data || []).map((u) => [u.id, u.full_name || u.email]));
}

function shapeBooking(row, names) {
  return {
    id: row.id,
    bookingId: row.booking_id,
    reason: row.reason,
    suspendedAt: row.suspended_at,
    suspendedBy: names.get(row.suspended_by) || 'The Director',
  };
}

function shapeClub(row, names) {
  return {
    id: row.id,
    patronId: row.patron_id,
    note: row.note,
    suspendedAt: row.suspended_at,
    suspendedBy: names.get(row.suspended_by) || 'The Director',
  };
}

/** Map bookingId → active suspension, for the given bookings (or all when ids is null). */
export async function activeBookingSuspensions(admin, bookingIds = null) {
  if (Array.isArray(bookingIds) && bookingIds.length === 0) return new Map();
  let q = admin
    .from('booking_suspensions')
    .select('id, booking_id, reason, suspended_by, suspended_at')
    .is('lifted_at', null);
  if (Array.isArray(bookingIds)) q = q.in('booking_id', unique(bookingIds));
  const { data, error } = await q;
  if (error) {
    if (isMissingTable(error)) return new Map();
    throw error;
  }
  const names = await namesById(admin, (data || []).map((r) => r.suspended_by));
  return new Map((data || []).map((r) => [r.booking_id, shapeBooking(r, names)]));
}

/** Map patronId → active club suspension (all clubs when ids is null). */
export async function activeClubSuspensions(admin, patronIds = null) {
  if (Array.isArray(patronIds) && patronIds.length === 0) return new Map();
  let q = admin
    .from('club_suspensions')
    .select('id, patron_id, note, suspended_by, suspended_at')
    .is('lifted_at', null);
  if (Array.isArray(patronIds)) q = q.in('patron_id', unique(patronIds));
  const { data, error } = await q;
  if (error) {
    if (isMissingTable(error)) return new Map();
    throw error;
  }
  const names = await namesById(admin, (data || []).map((r) => r.suspended_by));
  return new Map((data || []).map((r) => [r.patron_id, shapeClub(r, names)]));
}

/**
 * The logged-in patron's own active club suspension, or null.
 * Works with the patron's cookie client (RLS lets a patron read their own rows).
 */
export async function ownClubSuspension(supabase, patronId) {
  const { data } = await supabase
    .from('club_suspensions')
    .select('id, note, suspended_at')
    .eq('patron_id', patronId)
    .is('lifted_at', null)
    .maybeSingle();
  return data ? { id: data.id, note: data.note, suspendedAt: data.suspended_at } : null;
}

/** Ids of every approver account (SM1–SM4 and the Welfare Head). */
export async function approverUserIds(admin) {
  // (not the Director, who makes these changes)
  const roles = ALL_APPROVER_ROLES.filter((r) => r !== 'director');
  const { data, error } = await admin.from('users').select('id').in('role', roles);
  if (error) throw error;
  return (data || []).map((u) => u.id);
}

/** Best-effort bulk insert of notifications; never throws. */
export async function notify(admin, rows) {
  const list = (rows || []).filter((r) => r.user_id && r.message);
  if (list.length === 0) return;
  const { error } = await admin.from('notifications').insert(list);
  if (error) console.error('Notification insert failed:', error);
}

/** True when a Postgres error came from one of the suspension triggers. */
export function isSuspensionError(error, kind = 'CLUB_SUSPENDED') {
  return Boolean(error?.message && String(error.message).includes(kind));
}

export const CLUB_SUSPENDED_MESSAGE =
  'Your club has been suspended by the Director, so new bookings and requisition submissions are paused. See the note on your dashboard.';
