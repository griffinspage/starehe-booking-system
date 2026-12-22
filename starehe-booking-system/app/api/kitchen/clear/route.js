export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// app/api/kitchen/clear/route.js
// POST (multipart) — the Kitchen Department clears and signs a requisition.
//   orderId, note (optional), signatureSource ('saved'|'drawn') + signature (PNG)
// Records the sign-off immediately and responds; the kitchen-signed
// requisition is then built and emailed to the patron in the background
// (GET /api/documents/status?kind=kitchen reports the outcome).

import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { readSignatureChoice, storeSignature, SignatureError } from '@/lib/signatures';
import { processKitchenDocuments, runInBackground, isMissingSchema } from '@/lib/documents';
import { activeBookingSuspensions } from '@/lib/suspensions';
import { KITCHEN_SETUP_MESSAGE } from '@/lib/kitchen';

export async function POST(request) {
  const auth = await requireRole(['kitchen']);
  if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const formData = await request.formData();
    const orderId = formData.get('orderId');
    const note = String(formData.get('note') || '').trim().slice(0, 1000) || null;
    const choice = readSignatureChoice(formData, 'signature');

    if (!orderId) return NextResponse.json({ error: 'orderId is required.' }, { status: 400 });
    if (!choice.present) return NextResponse.json({ error: 'Sign the requisition to clear it.' }, { status: 400 });

    const admin = createAdminClient();
    const { data: order, error: orderError } = await admin.from('kitchen_orders').select('*').eq('id', orderId).maybeSingle();
    if (orderError) {
      if (isMissingSchema(orderError)) return NextResponse.json({ error: KITCHEN_SETUP_MESSAGE }, { status: 503 });
      throw orderError;
    }
    if (!order) return NextResponse.json({ error: 'This requisition could not be found.' }, { status: 404 });
    if (order.status === 'cleared') {
      return NextResponse.json({ error: 'This requisition has already been cleared.' }, { status: 409 });
    }

    const suspension = (await activeBookingSuspensions(admin, [order.booking_id])).get(order.booking_id);
    if (suspension) {
      return NextResponse.json(
        { error: `The Director has suspended this function (${suspension.reason}). It can't be cleared until the suspension is lifted.` },
        { status: 409 }
      );
    }

    let signature;
    try {
      signature = await storeSignature(admin, {
        choice,
        userId: auth.user.id,
        signerRole: 'kitchen',
        folder: order.booking_id,
        name: 'kitchen-requisition',
      });
    } catch (error) {
      if (error instanceof SignatureError) return NextResponse.json({ error: error.message }, { status: error.status });
      throw error;
    }

    // Only a still-pending order is updated, so two people clearing at the
    // same moment can't both succeed.
    const { data: updated, error: updateError } = await admin
      .from('kitchen_orders')
      .update({
        status: 'cleared',
        cleared_at: new Date().toISOString(),
        cleared_by: auth.user.id,
        signature_id: signature.id,
        kitchen_note: note,
        pdf_status: 'processing',
        pdf_error: null,
      })
      .eq('id', orderId)
      .eq('status', 'pending')
      .select('id');
    if (updateError) throw updateError;
    if (!updated?.length) {
      return NextResponse.json({ error: 'This requisition has already been cleared.' }, { status: 409 });
    }

    runInBackground(`kitchen documents ${orderId}`, () => processKitchenDocuments(orderId, { actorId: auth.user.id }));

    return NextResponse.json({ status: 'cleared', bookingId: order.booking_id, documents: 'processing' });
  } catch (error) {
    console.error('Kitchen clear error:', error);
    return NextResponse.json({ error: error?.message || 'Could not clear the requisition.' }, { status: 500 });
  }
}
