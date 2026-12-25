// app/director/approvals/page.js
// Functions where the patron asked for the Director's approval. Each reaches
// the Director once every other approver has signed; the Director signs the
// master list and the requisition (or rejects it).

import ApprovalQueue from '@/components/approvals/ApprovalQueue';

export const metadata = { title: 'Approvals · Director · Starehe SBMS' };

export default function DirectorApprovalsPage() {
  return <ApprovalQueue role="director" signatureHref="/director/signature" />;
}
