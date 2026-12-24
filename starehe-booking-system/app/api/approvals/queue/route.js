export const dynamic = 'force-dynamic';

// app/api/approvals/queue/route.js
// GET — club functions currently waiting on the logged-in approver.
// A booking is actionable only once the patron has submitted the
// requisition and every earlier stage (SM1 → SM2 → SM3 → SM4 → Welfare
// Head) has approved it. Returns compact card data; full details are
// fetched per booking from /api/approvals/review when a card is opened.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { getRoleQueue, getSuspendedBookings } from '@/lib/approvals';
import { ALL_APPROVER_ROLES } from '@/utils/approvalStages';

export async function GET() {
  const auth = await requireRole(ALL_APPROVER_ROLES);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const admin = createAdminClient();
    const [{ actionable, upstream }, suspended] = await Promise.all([getRoleQueue(admin, auth.role), getSuspendedBookings(admin)]);
    return NextResponse.json({ role: auth.role, items: actionable, upstreamCount: upstream.length, suspended });
  } catch (error) {
    console.error('Approval queue error:', error);
    return NextResponse.json({ error: 'Could not load the approval queue.' }, { status: 500 });
  }
}
