export const dynamic = 'force-dynamic';

// app/api/kitchen/orders/route.js
// GET ?status=pending|cleared — the Kitchen Department's requisitions.
// GET ?summary=1 — just { pendingCount, unreadCount } for the sidebar badges.
// Pending: soonest function first. Cleared: most recently cleared first.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { isMissingSchema } from '@/lib/documents';
import { describeOrders, KITCHEN_SETUP_MESSAGE } from '@/lib/kitchen';

export async function GET(request) {
  const auth = await requireRole(['kitchen', 'admin']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const status = request.nextUrl.searchParams.get('status') === 'cleared' ? 'cleared' : 'pending';
  const admin = createAdminClient();

  if (request.nextUrl.searchParams.get('summary') === '1') {
    const [{ count: pendingCount, error }, { count: unreadCount }] = await Promise.all([
      admin.from('kitchen_orders').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      admin.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', auth.user.id).eq('is_read', false),
    ]);
    return NextResponse.json({ pendingCount: error ? 0 : pendingCount || 0, unreadCount: unreadCount || 0 });
  }

  try {
    let query = admin.from('kitchen_orders').select('*').eq('status', status);
    query = status === 'cleared' ? query.order('cleared_at', { ascending: false }).limit(200) : query.limit(500);
    // The pending total is fetched at the same time, not afterwards
    const [{ data: orders, error }, { count: pending }] = await Promise.all([
      query,
      admin.from('kitchen_orders').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
    ]);
    if (error) {
      if (isMissingSchema(error)) return NextResponse.json({ items: [], counts: { pending: 0 }, setupNeeded: KITCHEN_SETUP_MESSAGE });
      throw error;
    }

    let items = await describeOrders(admin, orders || []);
    if (status === 'pending') {
      items = items.sort((a, b) => String(a.functionDate || '9999').localeCompare(String(b.functionDate || '9999')));
    }

    return NextResponse.json({ items, counts: { pending: pending || 0 } });
  } catch (error) {
    console.error('Kitchen orders error:', error);
    return NextResponse.json({ error: 'Could not load the requisitions.' }, { status: 500 });
  }
}
