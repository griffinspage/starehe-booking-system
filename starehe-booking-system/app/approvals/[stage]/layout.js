// app/approvals/[stage]/layout.js
// Valid stages: sm1, sm2, sm3, sm4, welfare, principal. Middleware ensures each approver
// can only open their own stage; anything else is a 404.

import { notFound } from 'next/navigation';
import { STAGE_TO_ROLE } from '@/utils/approvalStages';

export default function StageLayout({ children, params }) {
  if (!STAGE_TO_ROLE[params.stage]) notFound();
  return children;
}
