export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// app/api/pdf/generate/route.js
// POST { bookingId, sendEmail }  — Head of Student Welfare or admin.
//   sendEmail: true  → runs the full document step (PDF, kitchen, email) and
//                      waits for it, returning the exact outcome
//   otherwise        → rebuilds and stores the PDF only, and returns a
//                      short-lived link to it
// Final approval no longer calls this route; see lib/documents.js.

import { NextResponse } from 'next/server';
import { documentsMessage } from '@/lib/publicMessages';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireRole } from '@/lib/auth';
import { APPROVED_PDF_NAME, buildApprovedPdf, loadBookingBundle, processApprovedDocuments } from '@/lib/documents';

export async function POST(request) {
  try {
    const auth = await requireRole(['welfare_head', 'principal', 'director', 'admin']);
    if (auth.error) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { bookingId, sendEmail = false } = await request.json();
    if (!bookingId) return NextResponse.json({ error: 'bookingId is required' }, { status: 400 });

    if (sendEmail) {
      const result = await processApprovedDocuments(bookingId, { actorId: auth.user.id, isRetry: true });
      const ok = result.status === 'ready';
      return NextResponse.json(
        { status: ok ? 'success' : result.status, emailStatus: ok ? 'sent' : 'failed', error: documentsMessage('approved', result.status) },
        { status: ok ? 200 : 500 }
      );
    }

    const admin = createAdminClient();
    const bundle = await loadBookingBundle(admin, bookingId);
    const buffer = await buildApprovedPdf(admin, bundle);
    const path = `${bookingId}/${APPROVED_PDF_NAME}`;

    const { error: uploadError } = await admin.storage
      .from('documents')
      .upload(path, buffer, { contentType: 'application/pdf', upsert: true });
    if (uploadError) return NextResponse.json({ error: 'Could not upload the approved PDF.' }, { status: 500 });

    await admin.from('bookings').update({ pdf_path: path }).eq('id', bookingId);
    const { data: signed } = await admin.storage.from('documents').createSignedUrl(path, 60 * 5);

    return NextResponse.json({ status: 'success', path, signedUrl: signed?.signedUrl, emailStatus: 'not_requested' });
  } catch (error) {
    console.error('PDF generation error:', error);
    return NextResponse.json({ error: 'Could not create the PDF. Please try again.' }, { status: 500 });
  }
}
