// utils/approvalStages.js
// Single source of truth for the approval chain, the order rules and the
// approver portal URLs.
// URL segment ("stage") → role. Middleware already maps each role to
// /approvals/<stage>, so these must stay in sync with middleware.js.

// The stages every club function goes through.
export const APPROVAL_CHAIN = ['sm1', 'sm2', 'sm3', 'sm4', 'welfare_head'];

// Optional stage: only on bookings where the patron asked for the
// Principal's approval (bookings.needs_principal). The Principal is on the
// same level as the Head of Student Welfare.
export const PRINCIPAL_ROLE = 'principal';

// Optional stage: only on bookings where the patron asked for the
// Director's approval (bookings.needs_director). The Director signs last,
// after every other approver on the booking, and signs both the master
// list and the requisition. Signs from the Director portal (/director/approvals).
export const DIRECTOR_ROLE = 'director';

// Every role that can hold an approval (for role checks and portals).
export const ALL_APPROVER_ROLES = [...APPROVAL_CHAIN, PRINCIPAL_ROLE, DIRECTOR_ROLE];

// Roles that sign the requisition form as well as the master list.
export const REQUISITION_SIGNERS = ['welfare_head', DIRECTOR_ROLE];

export const ROLE_LABELS = {
  sm1: 'Senior Master 1',
  sm2: 'Senior Master 2',
  sm3: 'Senior Master 3',
  sm4: 'Senior Master 4',
  welfare_head: 'Head of Student Welfare',
  principal: 'Principal',
  director: 'Director',
};

export const ROLE_SHORT = {
  sm1: 'SM1',
  sm2: 'SM2',
  sm3: 'SM3',
  sm4: 'SM4',
  welfare_head: 'Welfare',
  principal: 'Principal',
  director: 'Director',
};

export const ROLE_ORDER = { sm1: 1, sm2: 2, sm3: 3, sm4: 4, welfare_head: 5, principal: 6, director: 7 };

export const STAGE_TO_ROLE = {
  sm1: 'sm1',
  sm2: 'sm2',
  sm3: 'sm3',
  sm4: 'sm4',
  welfare: 'welfare_head',
  principal: 'principal',
};

export const ROLE_TO_STAGE = Object.fromEntries(
  Object.entries(STAGE_TO_ROLE).map(([stage, role]) => [role, stage])
);

// ── How the approvals flow ───────────────────────────────────────────────
// 'parallel'   — SM1, SM2, SM3 and SM4 all receive the request at the same
//                time and may sign in any order; the Head of Student Welfare
//                can sign only once all four have signed.
// 'sequential' — the original queue: SM1 → SM2 → SM3 → SM4 → Welfare.
// Every screen and server check reads this one setting, so switching back is
// a one-word change here.
export const APPROVAL_MODE = 'parallel';

export const SENIOR_MASTERS = ['sm1', 'sm2', 'sm3', 'sm4'];
// Signs the master list AND the requisition (which then goes to the kitchen).
export const FINAL_ROLE = 'welfare_head';
// Sign after the four Senior Masters, side by side, in any order.
export const FINAL_ROLES = [FINAL_ROLE, PRINCIPAL_ROLE];

/**
 * Roles that must have approved before `role` may sign. Optional stages
 * (the Principal) count only on bookings that have them — see canSign.
 */
export function prerequisitesFor(role) {
  if (role === DIRECTOR_ROLE) return [...SENIOR_MASTERS, ...FINAL_ROLES]; // everyone else on the booking
  if (APPROVAL_MODE === 'sequential') {
    if (role === PRINCIPAL_ROLE) return [...SENIOR_MASTERS]; // same level as Welfare
    const i = APPROVAL_CHAIN.indexOf(role);
    return i > 0 ? APPROVAL_CHAIN.slice(0, i) : [];
  }
  return FINAL_ROLES.includes(role) ? SENIOR_MASTERS : [];
}

/**
 * The stages of one booking, in order, from its approval rows
 * ([{ approver_role }] or [{ role }]). Bookings that asked for the
 * Principal have a sixth row; with no rows, the standard five.
 */
export function chainRoles(rows) {
  const present = new Set((rows || []).map((r) => r.approver_role ?? r.role));
  const roles = ALL_APPROVER_ROLES.filter((r) => present.has(r));
  return roles.length ? roles : [...APPROVAL_CHAIN];
}

/**
 * True when every prerequisite of `role` has approved. chain: [{ role, decision }]
 * A prerequisite that isn't a stage of this booking (the Principal, when not
 * asked for) is skipped; the standard five always count.
 */
export function canSign(role, chain) {
  return prerequisitesFor(role)
    .filter((r) => APPROVAL_CHAIN.includes(r) || chain.some((c) => c.role === r))
    .every((r) => chain.find((c) => c.role === r)?.decision === 'approved');
}

/** Roles that can act right now: still pending and with every prerequisite approved. */
export function waitingOn(chain) {
  if (chain.some((c) => c.decision === 'rejected')) return [];
  return chain.filter((c) => c.decision === 'pending' && canSign(c.role, chain)).map((c) => c.role);
}

/** Roles that receive a request as soon as the patron submits it. */
export function firstRoles() {
  return APPROVAL_CHAIN.filter((r) => prerequisitesFor(r).length === 0);
}

/** "SM1, SM3 and Welfare" */
export function listRoles(roles, labels = ROLE_SHORT) {
  const names = roles.map((r) => labels[r] || r);
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** One line for where a pending request stands, e.g. "Waiting for SM1 and SM3". */
export function progressLine(chain) {
  const waiting = waitingOn(chain);
  if (waiting.length === 0) return chain.every((c) => c.decision === 'approved') ? 'All signatures in' : '';
  if (waiting.length === 1) return `With ${ROLE_LABELS[waiting[0]]}`;
  return `Waiting for ${listRoles(waiting)}`;
}

export function isApproverRole(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_ORDER, role);
}
