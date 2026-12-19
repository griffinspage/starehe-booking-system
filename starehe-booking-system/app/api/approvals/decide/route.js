export const dynamic = 'force-dynamic';
// Final approval waits for PDF generation + email (a few seconds).
export const maxDuration = 60;

// app/api/approvals/decide/route.js
// POST — records an approval/rejection, stores the signature,
// and on final approval generates the PDF + sends the email
// before responding.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { activeBookingSuspensions } from '@/lib/suspensions';
import { ROLE_LABELS } from '@/utils/approvalStages';

export async function POST(request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { error: 'Not authenticated' },
        { status: 401 }
      );
    }

    const formData = await request.formData();

    const approvalId = formData.get('approvalId');
    const decision = formData.get('decision');
    const comment = formData.get('comment') || '';
    const signatureFile = formData.get('signature');
    // 'drawn' = PNG drawn on the pad and sent in `signature`;
    // 'saved' = use the approver's saved signature on the server.
    const signatureSource =
      formData.get('signatureSource') === 'saved' ? 'saved' : 'drawn';

    // --------------------------------------------------
    // 0. Validate request
    // --------------------------------------------------

    if (
      !approvalId ||
      !['approved', 'rejected'].includes(decision)
    ) {
      return NextResponse.json(
        { error: 'Invalid request.' },
        { status: 400 }
      );
    }

    if (
      decision === 'approved' &&
      signatureSource === 'drawn' &&
      !signatureFile
    ) {
      return NextResponse.json(
        {
          error:
            'A signature is required to approve.',
        },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    // --------------------------------------------------
    // 1. Get approval + booking
    // --------------------------------------------------

    const {
      data: approval,
      error: approvalFetchError,
    } = await admin
      .from('approvals')
      .select('*, bookings(*)')
      .eq('id', approvalId)
      .single();

    if (approvalFetchError || !approval) {
      return NextResponse.json(
        { error: 'Approval not found.' },
        { status: 404 }
      );
    }

    // --------------------------------------------------
    // 2. Prevent duplicate decisions
    // --------------------------------------------------

    if (
      approval.decision &&
      approval.decision !== 'pending'
    ) {
      return NextResponse.json(
        {
          error:
            `This approval has already been ${approval.decision}.`,
        },
        { status: 409 }
      );
    }

    // --------------------------------------------------
    // 2a. Booking must still be open, and in the chain
    // --------------------------------------------------
    //
    // A booking rejected at an earlier stage can't be acted
    // on, and a booking only enters the chain once the
    // patron has submitted the requisition.

    if (approval.bookings?.status !== 'pending') {
      return NextResponse.json(
        {
          error:
            `This booking is already ${approval.bookings?.status || 'closed'} and can no longer be acted on.`,
        },
        { status: 409 }
      );
    }

    const { data: requisitionRow } = await admin
      .from('requisitions')
      .select('status')
      .eq('booking_id', approval.booking_id)
      .maybeSingle();

    if (requisitionRow?.status !== 'submitted') {
      return NextResponse.json(
        {
          error:
            'The patron has not submitted the requisition for this booking yet.',
        },
        { status: 409 }
      );
    }

    // The Director has paused this booking — nobody may sign it until lifted.
    const suspensions = await activeBookingSuspensions(admin, [approval.booking_id]);
    const suspension = suspensions.get(approval.booking_id);
    if (suspension) {
      return NextResponse.json(
        {
          error: `This booking has been suspended by the Director (${suspension.reason}). It cannot be approved or rejected until the suspension is lifted.`,
        },
        { status: 409 }
      );
    }

    // --------------------------------------------------
    // 2A. Verify the user's approver role
    // --------------------------------------------------

    const {
      data: profile,
      error: profileError,
    } = await admin
      .from('users')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profileError || !profile) {
      return NextResponse.json(
        {
          error:
            'Could not verify your user role.',
        },
        { status: 403 }
      );
    }

    if (profile.role !== approval.approver_role) {
      return NextResponse.json(
        {
          error:
            `You are not authorized to make this approval. ` +
            `This approval belongs to the ` +
            `${approval.approver_role.toUpperCase()} stage.`,
        },
        { status: 403 }
      );
    }

    // --------------------------------------------------
    // 2B. Enforce approval sequence
    // --------------------------------------------------
    //
    // An approval cannot proceed unless every previous
    // approval stage has been both approved and signed.
    //
    // Example:
    //
    // SM1 approved + signed
    //        ↓
    // SM2 can approve
    //
    // SM2 approved + signed
    //        ↓
    // SM3 can approve
    //
    // SM3 approved + signed
    //        ↓
    // SM4 can approve
    //
    // SM4 approved + signed
    //        ↓
    // Welfare Head can approve
    //

    if (
      approval.sequence_order > 1 &&
      decision === 'approved'
    ) {
      const {
        data: priorApprovals,
        error: priorApprovalsError,
      } = await admin
        .from('approvals')
        .select(
          'sequence_order, approver_role, decision, signature_id'
        )
        .eq(
          'booking_id',
          approval.booking_id
        )
        .lt(
          'sequence_order',
          approval.sequence_order
        )
        .order('sequence_order', {
          ascending: true,
        });

      if (priorApprovalsError) {
        throw priorApprovalsError;
      }

      const incompleteApproval = (
        priorApprovals || []
      ).find(
        (prior) =>
          prior.decision !== 'approved' ||
          !prior.signature_id
      );

      if (incompleteApproval) {
        return NextResponse.json(
          {
            error:
              `This approval cannot proceed because ` +
              `${incompleteApproval.approver_role.toUpperCase()} ` +
              `has not completed their approval and signature.`,
          },
          { status: 409 }
        );
      }
    }

    let signatureId = null;

    // --------------------------------------------------
    // 3. Save signature
    // --------------------------------------------------

    if (decision === 'approved') {
      const path =
        `${approval.booking_id}/` +
        `${approval.approver_role}-${Date.now()}.png`;

      let signatureBytes;

      if (signatureSource === 'saved') {
        // Copy the saved signature so this approval keeps its own
        // image even if the approver later replaces or deletes it.
        const { data: signer } = await admin
          .from('users')
          .select('saved_signature_path')
          .eq('id', user.id)
          .single();

        if (!signer?.saved_signature_path) {
          return NextResponse.json(
            {
              error:
                'You have no saved signature. Upload one under My Signature, or sign by hand.',
            },
            { status: 400 }
          );
        }

        const { data: savedFile, error: downloadError } =
          await admin.storage
            .from('signatures')
            .download(signer.saved_signature_path);

        if (downloadError || !savedFile) {
          throw downloadError || new Error('Saved signature could not be read.');
        }

        signatureBytes = Buffer.from(await savedFile.arrayBuffer());
      } else {
        signatureBytes = Buffer.from(
          await signatureFile.arrayBuffer()
        );
      }

      const {
        error: uploadError,
      } = await admin.storage
        .from('signatures')
        .upload(
          path,
          signatureBytes,
          {
            contentType: 'image/png',
          }
        );

      if (uploadError) {
        throw uploadError;
      }

      const {
        data: signature,
        error: sigInsertError,
      } = await admin
        .from('signatures')
        .insert({
          approval_id: approvalId,
          signer_id: user.id,
          signer_role: approval.approver_role,
          storage_path: path,
        })
        .select()
        .single();

      if (sigInsertError) {
        throw sigInsertError;
      }

      signatureId = signature.id;
    }

    // --------------------------------------------------
    // 4. Update approval
    // --------------------------------------------------

    const {
      error: updateError,
    } = await admin
      .from('approvals')
      .update({
        decision,
        comment,
        signature_id: signatureId,
        approver_id: user.id,
        decided_at:
          new Date().toISOString(),
      })
      .eq('id', approvalId);

    if (updateError) {
      throw updateError;
    }

    const bookingId =
      approval.booking_id;

    // --------------------------------------------------
    // 5. Rejection
    // --------------------------------------------------

    if (decision === 'rejected') {
      const {
        error: bookingRejectError,
      } = await admin
        .from('bookings')
        .update({
          status: 'rejected',
        })
        .eq('id', bookingId);

      if (bookingRejectError) {
        throw bookingRejectError;
      }

      const {
        data: booking,
      } = await admin
        .from('bookings')
        .select(
          'club_patron_id, function_name'
        )
        .eq('id', bookingId)
        .single();

      if (booking?.club_patron_id) {
        await admin
          .from('notifications')
          .insert({
            user_id:
              booking.club_patron_id,
            booking_id:
              bookingId,
            type:
              'booking_rejected',
            title: 'Request not approved',
            message:
              `${ROLE_LABELS[approval.approver_role] || 'An approver'} did not approve "${booking.function_name || 'your function'}".` +
              (comment ? ` Reason: ${comment}` : ''),
          });
      }

      return NextResponse.json({
        status: 'rejected',
      });
    }

    // --------------------------------------------------
    // 6. FINAL APPROVAL — WELFARE HEAD
    // --------------------------------------------------

    if (
      approval.sequence_order === 5
    ) {
      const {
        error: bookingApproveError,
      } = await admin
        .from('bookings')
        .update({
          status: 'approved',
        })
        .eq('id', bookingId);

      if (bookingApproveError) {
        throw bookingApproveError;
      }

      const {
        data: booking,
        error: bookingFetchError,
      } = await admin
        .from('bookings')
        .select(
          'club_patron_id, function_name'
        )
        .eq('id', bookingId)
        .single();

      if (bookingFetchError) {
        throw bookingFetchError;
      }

      // --------------------------------------------------
      // 7. PDF + EMAIL PROCESSING
      // --------------------------------------------------
      //
      // The approval is already saved and the booking is
      // already marked approved above, so a PDF/email failure
      // does not undo the approval — the patron is notified
      // instead.
      //
      // This runs before responding (a few seconds). Next 14
      // has no after() API, and un-awaited work can be killed
      // on serverless hosts such as Vercel once the response
      // is sent.

      const origin = request.nextUrl.origin;
      const functionLabel = `"${booking.function_name || 'Your function'}"`;

      const notifyPatron = async (type, title, message) => {
        if (!booking?.club_patron_id) return;
        const { error: notifyError } = await admin
          .from('notifications')
          .insert({
            user_id: booking.club_patron_id,
            booking_id: bookingId,
            type,
            title,
            message,
          });
        if (notifyError) {
          console.error('Failed to notify patron:', notifyError);
        }
      };

      let processingSucceeded = false;

      try {
        const pdfResponse = await fetch(`${origin}/api/pdf/generate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            // The PDF route only accepts welfare_head/admin sessions.
            Cookie: request.headers.get('cookie') || '',
          },
          body: JSON.stringify({ bookingId, sendEmail: true }),
          cache: 'no-store',
        });

        let pdfResult = {};
        try {
          pdfResult = await pdfResponse.json();
        } catch {
          pdfResult = {};
        }

        processingSucceeded =
          pdfResponse.ok &&
          pdfResult.status === 'success' &&
          pdfResult.emailStatus === 'sent';

        if (!processingSucceeded) {
          console.error('PDF/email processing failed:', pdfResult);
        }
      } catch (error) {
        console.error('PDF/email processing error:', error);
      }

      if (processingSucceeded) {
        await notifyPatron(
          'booking_approved',
          'Fully approved',
          `${functionLabel} has all five signatures. The signed PDF has been emailed to you and is ready to download.`
        );
      } else {
        await notifyPatron(
          'approval_processing_failed',
          'Approved — PDF delayed',
          `${functionLabel} is fully approved, but the signed PDF couldn't be created or emailed. The Student Welfare Office can resend it.`
        );
      }

      // --------------------------------------------------
      // 8. APPROVAL SUCCESS
      // --------------------------------------------------

      return NextResponse.json({
        status: 'approved',
        message: processingSucceeded
          ? 'Approval successful. The approved PDF was generated and emailed to the patron.'
          : 'Approval saved, but the PDF/email could not be completed. The patron has been notified.',
        pdfStatus: processingSucceeded ? 'sent' : 'failed',
        emailStatus: processingSucceeded ? 'sent' : 'failed',
      });
    }

    // --------------------------------------------------
    // 9. NON-FINAL APPROVAL
    // --------------------------------------------------

    const {
      data: booking,
    } = await admin
      .from('bookings')
      .select(
        'club_patron_id, function_name'
      )
      .eq('id', bookingId)
      .single();

    if (booking?.club_patron_id) {
      await admin
        .from('notifications')
        .insert({
          user_id:
            booking.club_patron_id,
          booking_id:
            bookingId,
          type:
            'pending_approval',
          title: `Signed by ${ROLE_LABELS[approval.approver_role] || 'an approver'}`,
          message:
            `"${booking.function_name || 'Your function'}" (${approval.sequence_order} of 5 signatures) ` +
            `has moved to the next approver.`,
        });
    }

    // --------------------------------------------------
    // 10. Notify next approver(s)
    // --------------------------------------------------

    const nextSequence =
      approval.sequence_order + 1;

    const {
      data: nextApproval,
    } = await admin
      .from('approvals')
      .select(
        'approver_role'
      )
      .eq(
        'booking_id',
        bookingId
      )
      .eq(
        'sequence_order',
        nextSequence
      )
      .maybeSingle();

    if (nextApproval) {
      const {
        data: nextUsers,
      } = await admin
        .from('users')
        .select('id')
        .eq(
          'role',
          nextApproval.approver_role
        );

      if (
        nextUsers &&
        nextUsers.length > 0
      ) {
        const notifications =
          nextUsers.map(
            (u) => ({
              user_id: u.id,
              booking_id:
                bookingId,
              type:
                'pending_approval',
              title: 'New request in your queue',
              message:
                `"${booking.function_name || 'A club function'}" is ready for your signature ` +
                `(signed by ${ROLE_LABELS[approval.approver_role] || 'the previous approver'}).`,
            })
          );

        await admin
          .from('notifications')
          .insert(
            notifications
          );
      }
    }

    return NextResponse.json({
      status: 'approved',
    });
  } catch (error) {
    console.error(
      'Error processing approval decision:',
      error
    );

    return NextResponse.json(
      {
        error:
          error?.message ||
          'Internal server error',
      },
      { status: 500 }
    );
  }
}