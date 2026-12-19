// utils/approvalStages.js
// Single source of truth for the approval chain and the approver portal URLs.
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

export function isApproverRole(role) {
  return Object.prototype.hasOwnProperty.call(ROLE_ORDER, role);
}
