import ApprovalQueue from '@/components/approvals/ApprovalQueue';

export const metadata = { title: 'Approval Queue · Starehe SBMS' };

export default function QueuePage({ params }) {
  return <ApprovalQueue stage={params.stage} />;
}
