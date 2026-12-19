// app/approvals/layout.js
// Approver portal shell. Approvers (SM1–SM4, Welfare Head) get the sidebar
// menu; an admin opening a read-only review page gets the simple top bar.
// Middleware has already restricted who can reach /approvals/*.

import ApprovalTopBar from '@/components/layout/ApprovalTopBar';
import ApprovalSidebar from '@/components/layout/ApprovalSidebar';
import { createClient } from '@/lib/supabase/server';
import { ROLE_TO_STAGE } from '@/utils/approvalStages';

export const dynamic = 'force-dynamic';

export default async function ApprovalsLayout({ children }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile = null;
  if (user) {
    const { data } = await supabase.from('users').select('role, full_name').eq('id', user.id).single();
    profile = data;
  }

  const stage = ROLE_TO_STAGE[profile?.role];

  if (!stage) {
    return (
      <div className="min-h-screen bg-surface-muted">
        <ApprovalTopBar />
        <main className="mx-auto max-w-5xl px-5 py-8 lg:px-8">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-muted lg:flex">
      <ApprovalSidebar stage={stage} role={profile.role} name={profile.full_name} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
