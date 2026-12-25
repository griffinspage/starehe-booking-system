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
//       Student Welfare and the Director: they also sign the requisition form
//   welfareNote (optional, ≤500)  — Welfare's note to the patron, printed on
//       the requisition the patron receives from the Kitchen Department
//
// When the Head of Student Welfare signs, the requisition goes to the
// Kitchen Department straight away (in the background) — unless the booking
// also needs the Director, who signs last (master list and requisition);
// then nothing goes to the patron or the kitchen until the Director signs.
// When EVERY stage of the booking has signed — Welfare, plus the Principal
// on bookings where the patron asked for the Principal's approval — the
// booking is marked approved and the response returns immediately with
// documents:'processing'. lib/documents.js then builds the signed master
// list and sends it to the patron, recording the exact outcome
// (GET /api/documents/status reads it). Two last signatures landing at the
// same moment can't both complete it (conditional update).
//
// Order rules come from utils/approvalStages.js (APPROVAL_MODE): in parallel
// mode SM1–SM4 sign in any order; Welfare and the Principal only after all
// four, in either order. After each signature the patron and the approvers
// still to sign are told who signed.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { activeBookingSuspensions } from '@/lib/suspensions';
import { readSignatureChoice, storeSignature, SignatureError } from '@/lib/signatures';
import {
  processApprovedDocuments,
  sendRequisitionToKitchen,
  runInBackground,
  isMissingSchema,
} from '@/lib/documents';
import {
  APPROVAL_CHAIN,
  DIRECTOR_ROLE,
  FINAL_ROLE,
  FINAL_ROLES,
  PRINCIPAL_ROLE,
  REQUISITION_SIGNERS,
  ROLE_LABELS,
  SENIOR_MASTERS,
  canSign,
  chainRoles,
  listRoles,
  prerequisitesFor,
  waitingOn,
} from '@/utils/approvalStages';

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
    // Head of Student Welfare only: a note for the patron on the requisition
    const welfareNote = String(formData.get('welfareNote') || '').trim().replace(/\s+\n/g, '\n').slice(0, 500) || null;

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

    // The Head of Student Welfare and the Director also sign the requisition form.
    const signsRequisition = REQUISITION_SIGNERS.includes(approval.approver_role);
    if (decision === 'approved' && signsRequisition && !requisitionChoice.present) {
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

    // The Principal's stage is sign-only: it approves, never rejects.
    if (decision === 'rejected' && approval.approver_role === PRINCIPAL_ROLE) {
      return json({ error: 'The Principal approves by signing; this stage has no rejection.' }, 400);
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

    // ── 2B. Every stage this one depends on has approved and signed ────────
    const prereqs = prerequisitesFor(approval.approver_role);
    if (prereqs.length && decision === 'approved') {
      const { data: prior, error: priorError } = await admin
        .from('approvals')
        .select('approver_role, decision, signature_id')
        .eq('booking_id', approval.booking_id)
        .in('approver_role', prereqs);
      if (priorError) throw priorError;

      // Optional stages (the Principal) only count on bookings that have them.
      const missing = prereqs.filter((r) => {
        const p = (prior || []).find((x) => x.approver_role === r);
        if (!p) return APPROVAL_CHAIN.includes(r);
        return p.decision !== 'approved' || !p.signature_id;
      });
      if (missing.length) {
        return json(
          {
            error: `This request can't be signed yet: ${listRoles(missing, ROLE_LABELS)} ${missing.length === 1 ? 'has' : 'have'} not signed it.`,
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
        if (signsRequisition) {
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
    // Only if still pending: two people acting at the same moment can't both win.
    const { data: recorded, error: updateError } = await admin
      .from('approvals')
      .update({
        decision,
        comment,
        signature_id: signatureId,
        approver_id: user.id,
        decided_at: new Date().toISOString(),
      })
      .eq('id', approvalId)
      .eq('decision', 'pending')
      .select('id');
    if (updateError) throw updateError;
    if (!recorded?.length) return json({ error: 'This approval has just been decided by someone else.' }, 409);

    if (requisitionSignatureId && requisitionRow?.id && approval.approver_role === DIRECTOR_ROLE) {
      const { error: dirSigError } = await admin
        .from('requisitions')
        .update({ director_signature_id: requisitionSignatureId })
        .eq('id', requisitionRow.id);
      // Before migration 13 the PDF reuses the Director's master-list signature.
      if (dirSigError && !isMissingSchema(dirSigError)) console.error('Director requisition signature link failed:', dirSigError);
    } else if (requisitionSignatureId && requisitionRow?.id) {
      const linkRequisition = (fields) => admin.from('requisitions').update(fields).eq('id', requisitionRow.id);
      let { error: reqSigError } = await linkRequisition({ welfare_signature_id: requisitionSignatureId, welfare_note: welfareNote });
      // Before migration 09 there is no welfare_note column: save the signature alone.
      if (reqSigError && isMissingSchema(reqSigError)) {
        ({ error: reqSigError } = await linkRequisition({ welfare_signature_id: requisitionSignatureId }));
      }
      // Before migration 05 the column doesn't exist: the PDF then reuses
      // the master-list signature on the requisition page.
      if (reqSigError && !isMissingSchema(reqSigError)) console.error('Requisition signature link failed:', reqSigError);
    }

    const bookingId = approval.booking_id;
    const booking = approval.bookings;
    const fn = `"${booking.function_name || 'Your function'}"`;
    const stageLabel = ROLE_LABELS[approval.approver_role] || 'An approver';
    const shortName = `"${booking.function_name || 'A club function'}"`;

    // Where every stage stands now (after this decision)
    const loadChain = async () => {
      const { data: rows, error } = await admin
        .from('approvals')
        .select('id, approver_role, decision, decided_at')
        .eq('booking_id', bookingId);
      if (error) throw error;
      return chainRoles(rows).map((r) => {
        const row = (rows || []).find((c) => c.approver_role === r);
        return { role: r, id: row?.id || '', decision: row?.decision || 'pending', decidedAt: row?.decided_at || '' };
      });
    };
    const usersWithRoles = async (roles) => {
      if (!roles.length) return [];
      const { data } = await admin.from('users').select('id, role').in('role', roles);
      return data || [];
    };
    const insertNotifications = async (rows) => {
      if (!rows.length) return;
      const { error } = await admin.from('notifications').insert(rows);
      if (error) console.error('Notification insert failed:', error);
    };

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

      // Approvers who could still have signed it don't need to any more
      try {
        const chain = await loadChain();
        const others = chain
          .filter((c) => c.decision === 'pending' && canSign(c.role, chain))
          .map((c) => c.role);
        const people = await usersWithRoles(others);
        await insertNotifications(
          people.map((u) => ({
            user_id: u.id,
            booking_id: bookingId,
            type: 'booking_rejected',
            title: 'Request closed',
            message: `${stageLabel} did not approve ${shortName}, so it has been closed. No action is needed from you.`,
          }))
        );
      } catch (error) {
        console.error('Rejection notifications failed:', error);
      }
      return json({ status: 'rejected' });
    }

    // ── 6. Every stage has signed: respond now, documents in background ────
    const chainNow = await loadChain();
    const allSigned = chainNow.every((c) => c.decision === 'approved');
    if (allSigned) {
      // Only one request can move the booking to approved.
      const { data: won, error: approveError } = await admin
        .from('bookings')
        .update({ status: 'approved' })
        .eq('id', bookingId)
        .eq('status', 'pending')
        .select('id');
      if (approveError) throw approveError;
      if (!won?.length) return json({ status: 'approved' }); // the other last signature is completing it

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

    // ── 6B. Welfare signed but the Principal hasn't yet ────────────────────
    // The requisition follows its normal route to the kitchen now; the signed
    // master list waits for the Principal.
    const principalPending = chainNow.some((c) => c.role === PRINCIPAL_ROLE && c.decision === 'pending');
    const needsDirector = chainNow.some((c) => c.role === DIRECTOR_ROLE);
    // With the Director on the booking, the requisition waits for the Director.
    const requisitionNow = approval.approver_role === FINAL_ROLE && principalPending && !needsDirector;
    if (requisitionNow) {
      runInBackground(`requisition to kitchen for ${bookingId}`, () =>
        sendRequisitionToKitchen(bookingId, { actorId: user.id })
      );
    }

    // ── 7. Not final: tell the patron and the other approvers ──────────────
    try {
      const chain = chainNow;
      const myRole = approval.approver_role;
      const signedCount = chain.filter((c) => c.decision === 'approved').length;
      const smSigned = chain.filter((c) => SENIOR_MASTERS.includes(c.role) && c.decision === 'approved').length;

      // Stages this signature has just opened up (e.g. Welfare once all four
      // Senior Masters have signed). If the last two sign at the same moment,
      // only the later of them sends the "ready for you" message.
      const isLatestPrerequisite = (role) => {
        const pre = chain.filter((c) => prerequisitesFor(role).includes(c.role));
        const latest = pre.reduce((a, b) => (`${b.decidedAt}|${b.id}` > `${a.decidedAt}|${a.id}` ? b : a));
        return latest.role === myRole;
      };
      const unlocked = chain
        .filter(
          (c) =>
            c.decision === 'pending' &&
            prerequisitesFor(c.role).includes(myRole) &&
            canSign(c.role, chain) &&
            isLatestPrerequisite(c.role)
        )
        .map((c) => c.role);
      const stillWaiting = waitingOn(chain);
      const peers = stillWaiting.filter((r) => !unlocked.includes(r) && r !== myRole);

      const notifications = [];
      if (booking.club_patron_id) {
        const next = unlocked.includes(DIRECTOR_ROLE)
          ? ' Every other approver has signed — it is now with the Director for the final signature.'
          : unlocked.length
          ? ` Every Senior Master has signed — it is now with the ${listRoles(unlocked, ROLE_LABELS)}.`
          : stillWaiting.length
            ? ` Still waiting for ${listRoles(stillWaiting, ROLE_LABELS)}.`
            : '';
        const requisitionLine = requisitionNow
          ? ' Your requisition form has gone to the Kitchen Department. The signed master list will come once the Principal signs.'
          : '';
        notifications.push({
          user_id: booking.club_patron_id,
          booking_id: bookingId,
          type: 'pending_approval',
          title: `Signed by ${stageLabel}`,
          message: `${fn}: ${signedCount} of ${chain.length} signatures.${next}${requisitionLine}`,
        });
      }

      const people = await usersWithRoles([...unlocked, ...peers]);
      for (const u of people) {
        if (unlocked.includes(u.role)) {
          notifications.push({
            user_id: u.id,
            booking_id: bookingId,
            type: 'pending_approval',
            title: 'New request in your queue',
            message: `${shortName} has every signature it needs before yours and is ready for your signature.`,
          });
        } else {
          const others = stillWaiting.filter((r) => r !== u.role);
          const progress = FINAL_ROLES.includes(myRole)
            ? `${shortName}: every Senior Master has signed, and so has the ${stageLabel}.`
            : `${shortName}: ${smSigned} of ${SENIOR_MASTERS.length} Senior Masters have signed.`;
          notifications.push({
            user_id: u.id,
            booking_id: bookingId,
            type: 'pending_approval',
            title: `${stageLabel} has signed`,
            message: `${progress}${
              others.length ? ` Also still waiting for ${listRoles(others, ROLE_LABELS)}.` : ' Only your signature is left.'
            }`,
          });
        }
      }
      await insertNotifications(notifications);
    } catch (error) {
      // The signature is saved; a failed notification must not undo that.
      console.error('Approval notifications failed:', error);
    }

    return json({ status: 'approved', requisitionSent: requisitionNow, toDirector: needsDirector });
  } catch (error) {
    console.error('Error processing approval decision:', error);
    return json({ error: 'The decision could not be saved. Please try again.' }, 500);
  }
}
