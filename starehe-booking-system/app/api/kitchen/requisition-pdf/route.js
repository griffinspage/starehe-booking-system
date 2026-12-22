export const dynamic = 'force-dynamic';
export const maxDuration = 30;

// app/api/kitchen/requisition-pdf/route.js
// GET ?bookingId=… — the requisition form as a PDF for the kitchen to print
// (Welfare's signature, plus the kitchen's once cleared). No student list.

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { buildRequisitionPdf, loadBookingBundle } from '@/lib/documents';

export async function GET(request) {
  const auth = await requireRole(['kitchen', 'admin']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const bookingId = request.nextUrl.searchParams.get('bookingId');
  if (!bookingId) return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });

  const admin = createAdminClient();
  const { data: order } = await admin.from('kitchen_orders').select('*').eq('booking_id', bookingId).maybeSingle();
  if (!order) return NextResponse.json({ error: 'This requisition has not been sent to the kitchen.' }, { status: 404 });

  try {
    const bundle = await loadBookingBundle(admin, bookingId);
    const buffer = await buildRequisitionPdf(admin, bundle, order);
    const name = `${bundle.booking.booking_number || 'requisition'}-requisition.pdf`.replace(/[^\w.-]/g, '_');
    return new NextResponse(buffer, {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${name}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (error) {
    console.error('Kitchen requisition PDF error:', error);
    return NextResponse.json({ error: 'Could not create the requisition PDF.' }, { status: 500 });
  }
}
