export const dynamic = 'force-dynamic';
// The response is sent straight away; on final approval the documents are
// prepared in the background, which may take up to this long.
export const maxDuration = 60;

// app/api/approvals/decide/route.js
// POST (multipart) — records an approval or rejection with its signature.
//
//   approvalId, decision ('approved' | 'rejected'), comment
//   signatureSource ('saved' | 'drawn') + signature (PNG)      — master list
//   requisitionSignatureSource + requisitionSignature (PNG)    — Head of
//       Student Welfare only: they also sign the requisition form
//
// On the final (Head of Student Welfare) approval the booking is marked
// approved and the response returns immediately with documents:'processing'.
// lib/documents.js then, in the background, sends the requisition to the
// Kitchen Department, builds the signed PDF and emails it to the patron,
// recording the exact outcome (GET /api/documents/status reads it).

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { activeBookingSuspensions } from '@/lib/suspensions';
import { readSignatureChoice, storeSignature, SignatureError } from '@/lib/signatures';
import { processApprovedDocuments, runInBackground, isMissingSchema } from '@/lib/documents';
import { ROLE_LABELS } from '@/utils/approvalStages';

const json = (body, status = 200) => NextResponse.json(body, { status });

export async function POST(request) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return json({ error: 'Not authenticated' }, 401);

    const formData = await request.formData();
    const approvalId = formData.get('approvalId');
    const decision = formData.get('decision');
    const comment = String(formData.get('comment') || '').trim().slice(0, 2000);
    const masterChoice = readSignatureChoice(formData, 'signature');
    const requisitionChoice = readSignatureChoice(formData, 'requisitionSignature');

    // ── 0. Validate ─────────────────────────────────────────────────────────
    if (!approvalId || !['approved', 'rejected'].includes(decision)) {
      return json({ error: 'Invalid request.' }, 400);
    }
    if (decision === 'rejected' && !comment) {
      return json({ error: 'Add a short reason so the patron knows why the request was rejected.' }, 400);
    }
    if (decision === 'approved' && !masterChoice.present) {
      return json({ error: 'A signature is required to approve.' }, 400);
    }

    const admin = createAdminClient();

    // ── 1. Approval + booking ──────────────────────────────────────────────
    const { data: approval, error: approvalFetchError } = await admin
      .from('approvals')
      .select('*, bookings(*)')
      .eq('id', approvalId)
      .single();
    if (approvalFetchError || !approval) return json({ error: 'Approval not found.' }, 404);

    const isFinal = approval.approver_role === 'welfare_head';
    if (decision === 'approved' && isFinal && !requisitionChoice.present) {
      return json({ error: 'Sign the requisition form as well as the master list.' }, 400);
    }

    // ── 2. Still open, in the chain, not suspended ─────────────────────────
    if (approval.decision && approval.decision !== 'pending') {
      return json({ error: `This approval has already been ${approval.decision}.` }, 409);
    }
    if (approval.bookings?.status !== 'pending') {
      return json(
        { error: `This booking is already ${approval.bookings?.status || 'closed'} and can no longer be acted on.` },
        409
      );
    }

    const { data: requisitionRow } = await admin
      .from('requisitions')
      .select('id, status')
      .eq('booking_id', approval.booking_id)
      .maybeSingle();
    if (requisitionRow?.status !== 'submitted') {
      return json({ error: 'The patron has not submitted the requisition for this booking yet.' }, 409);
    }

    const suspension = (await activeBookingSuspensions(admin, [approval.booking_id])).get(approval.booking_id);
    if (suspension) {
      return json(
        {
          error: `This booking has been suspended by the Director (${suspension.reason}). It cannot be approved or rejected until the suspension is lifted.`,
        },
        409
      );
    }

    // ── 2A. The caller holds this stage's role ─────────────────────────────
    const { data: profile } = await admin.from('users').select('role').eq('id', user.id).single();
    if (!profile) return json({ error: 'Could not verify your user role.' }, 403);
    if (profile.role !== approval.approver_role) {
      return json(
        {
          error: `You are not authorized to make this approval. It belongs to the ${ROLE_LABELS[approval.approver_role] || approval.approver_role} stage.`,
        },
        403
      );
    }

    // ── 2B. Every earlier stage approved and signed ────────────────────────
    if (approval.sequence_order > 1 && decision === 'approved') {
      const { data: prior, error: priorError } = await admin
        .from('approvals')
        .select('sequence_order, approver_role, decision, signature_id')
        .eq('booking_id', approval.booking_id)
        .lt('sequence_order', approval.sequence_order)
        .order('sequence_order', { ascending: true });
      if (priorError) throw priorError;

      const incomplete = (prior || []).find((p) => p.decision !== 'approved' || !p.signature_id);
      if (incomplete) {
        return json(
          {
            error: `This approval cannot proceed because ${ROLE_LABELS[incomplete.approver_role] || incomplete.approver_role} has not completed their approval and signature.`,
          },
          409
        );
      }
    }

    // ── 3. Signatures ──────────────────────────────────────────────────────
    let signatureId = null;
    let requisitionSignatureId = null;

    if (decision === 'approved') {
      const common = { userId: user.id, signerRole: approval.approver_role, folder: approval.booking_id, approvalId };
      try {
        ({ id: signatureId } = await storeSignature(admin, {
          ...common,
          choice: masterChoice,
          name: `${approval.approver_role}`,
        }));
        if (isFinal) {
          ({ id: requisitionSignatureId } = await storeSignature(admin, {
            ...common,
            choice: requisitionChoice,
            name: `${approval.approver_role}-requisition`,
          }));
        }
      } catch (error) {
        if (error instanceof SignatureError) return json({ error: error.message }, error.status);
        throw error;
      }
    }

    // ── 4. Record the decision ─────────────────────────────────────────────
    const { error: updateError } = await admin
      .from('approvals')
      .update({
        decision,
        comment,
        signature_id: signatureId,
        approver_id: user.id,
        decided_at: new Date().toISOString(),
      })
      .eq('id', approvalId);
    if (updateError) throw updateError;

    if (requisitionSignatureId && requisitionRow?.id) {
      const { error: reqSigError } = await admin
        .from('requisitions')
        .update({ welfare_signature_id: requisitionSignatureId })
        .eq('id', requisitionRow.id);
      // Before migration 05 the column doesn't exist: the PDF then reuses
      // the master-list signature on the requisition page.
      if (reqSigError && !isMissingSchema(reqSigError)) console.error('Requisition signature link failed:', reqSigError);
    }

    const bookingId = approval.booking_id;
    const booking = approval.bookings;
    const fn = `"${booking.function_name || 'Your function'}"`;
    const stageLabel = ROLE_LABELS[approval.approver_role] || 'An approver';

    // ── 5. Rejection ───────────────────────────────────────────────────────
    if (decision === 'rejected') {
      const { error: rejectError } = await admin.from('bookings').update({ status: 'rejected' }).eq('id', bookingId);
      if (rejectError) throw rejectError;

      if (booking.club_patron_id) {
        await admin.from('notifications').insert({
          user_id: booking.club_patron_id,
          booking_id: bookingId,
          type: 'booking_rejected',
          title: 'Request not approved',
          message: `${stageLabel} did not approve ${fn}.${comment ? ` Reason: ${comment}` : ''}`,
        });
      }
      return json({ status: 'rejected' });
    }

    // ── 6. Final approval: respond now, prepare documents in background ────
    if (isFinal) {
      const { error: approveError } = await admin
        .from('bookings')
        .update({ status: 'approved' })
        .eq('id', bookingId);
      if (approveError) throw approveError;

      // Mark "processing" before responding so any screen that checks right
      // away sees the correct state.
      const { error: statusError } = await admin
        .from('bookings')
        .update({ documents_status: 'processing', documents_error: null, documents_updated_at: new Date().toISOString() })
        .eq('id', bookingId);
      if (statusError && !isMissingSchema(statusError)) console.error('Documents status update failed:', statusError);

      runInBackground(`documents for ${bookingId}`, () => processApprovedDocuments(bookingId, { actorId: user.id }));

      return json({ status: 'approved', final: true, bookingId, documents: 'processing' });
    }

    // ── 7. Not final: tell the patron and the next approver ────────────────
    const notifications = [];
    if (booking.club_patron_id) {
      notifications.push({
        user_id: booking.club_patron_id,
        booking_id: bookingId,
        type: 'pending_approval',
        title: `Signed by ${stageLabel}`,
        message: `${fn} (${approval.sequence_order} of 5 signatures) has moved to the next approver.`,
      });
    }

    const { data: nextApproval } = await admin
      .from('approvals')
      .select('approver_role')
      .eq('booking_id', bookingId)
      .eq('sequence_order', approval.sequence_order + 1)
      .maybeSingle();

    if (nextApproval) {
      const { data: nextUsers } = await admin.from('users').select('id').eq('role', nextApproval.approver_role);
      for (const u of nextUsers || []) {
        notifications.push({
          user_id: u.id,
          booking_id: bookingId,
          type: 'pending_approval',
          title: 'New request in your queue',
          message: `"${booking.function_name || 'A club function'}" is ready for your signature (signed by ${stageLabel}).`,
        });
      }
    }

    if (notifications.length) {
      const { error: notifyError } = await admin.from('notifications').insert(notifications);
      if (notifyError) console.error('Notification insert failed:', notifyError);
    }

    return json({ status: 'approved' });
  } catch (error) {
    console.error('Error processing approval decision:', error);
    return json({ error: 'The decision could not be saved. Please try again.' }, 500);
  }
}
