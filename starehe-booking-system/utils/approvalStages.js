// utils/approvalStages.js
// Single source of truth for the approval chain, the order rules and the
// approver portal URLs.
// URL segment ("stage") → role. Middleware already maps each role to
// /approvals/<stage>, so these must stay in sync with middleware.js.

export const APPROVAL_CHAIN = ['sm1', 'sm2', 'sm3', 'sm4', 'welfare_head'];

export const ROLE_LABELS = {
  sm1: 'Senior Master 1',
  sm2: 'Senior Master 2',
  sm3: 'Senior Master 3',
  sm4: 'Senior Master 4',
  welfare_head: 'Head of Student Welfare',
};

export const ROLE_SHORT = {
  sm1: 'SM1',
  sm2: 'SM2',
  sm3: 'SM3',
  sm4: 'SM4',
  welfare_head: 'Welfare',
};

export const ROLE_ORDER = { sm1: 1, sm2: 2, sm3: 3, sm4: 4, welfare_head: 5 };

export const STAGE_TO_ROLE = {
  sm1: 'sm1',
  sm2: 'sm2',
  sm3: 'sm3',
  sm4: 'sm4',
  welfare: 'welfare_head',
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
export const FINAL_ROLE = 'welfare_head';

/** Roles that must have approved before `role` may sign. */
export function prerequisitesFor(role) {
  if (APPROVAL_MODE === 'sequential') {
    const i = APPROVAL_CHAIN.indexOf(role);
    return i > 0 ? APPROVAL_CHAIN.slice(0, i) : [];
  }
  return role === FINAL_ROLE ? SENIOR_MASTERS : [];
}

/** True when every prerequisite of `role` has approved. chain: [{ role, decision }] */
export function canSign(role, chain) {
  return prerequisitesFor(role).every((r) => chain.find((c) => c.role === r)?.decision === 'approved');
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
