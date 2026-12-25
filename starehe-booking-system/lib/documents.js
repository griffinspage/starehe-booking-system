// lib/documents.js
// Server-only. Everything that happens to the signed documents after a
// signature, in one place:
//
//   Final approval (Head of Student Welfare)  → processApprovedDocuments()
//     1. the requisition + function details go to the Kitchen Department
//     2. the PDF (cover, master list, requisition) is built and stored
//     3. it is emailed to the patron
//   Kitchen sign-off                          → processKitchenDocuments()
//     the requisition, now signed by the kitchen, is built, stored and
//     emailed to the patron
//
// These run in the background (runInBackground) so the person who signed
// gets an instant answer. Each step records its outcome in the database
// (bookings.documents_status / kitchen_orders.pdf_status) with a plain-words
// reason when something fails, so the screens can report exactly what
// happened and offer a retry.
//
// Everything is called directly — no HTTP calls back into our own API,
// which used to fail on the live server and lose the reason.

import React from 'react';
import { renderToBuffer } from '@react-pdf/renderer';
import { waitUntil } from '@vercel/functions';
import { createAdminClient } from '@/lib/supabase/admin';
import { templateHeaderImage } from '@/lib/masterListTemplates';
import ApprovedFunctionDocument from '@/pdf/ApprovedFunctionDocument';
import RequisitionDocument from '@/pdf/RequisitionDocument';
import { getTransport } from '@/emails/transport';
import { functionApprovedTemplate } from '@/emails/FunctionApprovedTemplate';
import { kitchenClearedTemplate } from '@/emails/kitchenClearedTemplate';
import { formatDate } from '@/utils/time';

export const APPROVED_PDF_NAME = 'approved-function.pdf';
export const KITCHEN_PDF_NAME = 'requisition-kitchen-signed.pdf';

const schoolName = () => process.env.NEXT_PUBLIC_SCHOOL_NAME || "Starehe Boys' Centre";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

/**
 * Keeps work running after the response is sent. On Vercel, waitUntil holds
 * the function open until the promise settles (within maxDuration); on a
 * normal Node server the promise simply keeps running.
 */
export function runInBackground(label, task) {
  const promise = Promise.resolve()
    .then(task)
    .catch((error) => console.error(`[background] ${label} failed:`, error));
  try {
    waitUntil(promise);
  } catch {
    // not running on Vercel — nothing to do
  }
  return promise;
}

/** Table / column missing — migration 05 hasn't been run yet. */
export function isMissingSchema(error) {
  return ['42P01', 'PGRST205', '42703', 'PGRST204'].includes(error?.code);
}

async function updateBooking(admin, bookingId, fields) {
  const { error } = await admin.from('bookings').update(fields).eq('id', bookingId);
  if (error && !isMissingSchema(error)) console.error('Booking update failed:', error);
  return !error;
}

async function setDocumentsStatus(admin, bookingId, status, error = null) {
  return updateBooking(admin, bookingId, {
    documents_status: status,
    documents_error: error,
    documents_updated_at: new Date().toISOString(),
  });
}

async function setKitchenPdfStatus(admin, orderId, status, error = null) {
  const { error: updateError } = await admin
    .from('kitchen_orders')
    .update({ pdf_status: status, pdf_error: error })
    .eq('id', orderId);
  if (updateError) console.error('Kitchen order update failed:', updateError);
}

async function notifyUsers(admin, userIds, { bookingId, type, title, message }) {
  const ids = [...new Set((userIds || []).filter(Boolean))];
  if (ids.length === 0) return;
  const rows = ids.map((user_id) => ({ user_id, booking_id: bookingId, type, title, message }));
  let { error } = await admin.from('notifications').insert(rows);
  // Before migration 05 the kitchen notification types don't exist yet.
  if (error && error.code === '23514') {
    ({ error } = await admin.from('notifications').insert(rows.map((r) => ({ ...r, type: 'system' }))));
  }
  if (error) console.error('Notification insert failed:', error);
}

async function userIdsWithRole(admin, role) {
  const { data } = await admin.from('users').select('id').eq('role', role);
  return (data || []).map((u) => u.id);
}

/** Plain-words reason for a failed SMTP send. */
function describeEmailError(error) {
  const code = error?.code || '';
  if (code === 'EAUTH') return 'the email server rejected the login (check SMTP_USER and SMTP_PASSWORD on the server)';
  if (['ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNREFUSED', 'EDNS'].includes(code)) {
    return "the server couldn't connect to the email server (check SMTP_HOST and SMTP_PORT)";
  }
  if (code === 'EENVELOPE') return 'the email server refused the sender or recipient address';
  const text = String(error?.response || error?.message || 'unknown error').replace(/\s+/g, ' ').trim();
  return `the email server returned: ${text.slice(0, 160)}`;
}

function emailNotConfigured() {
  const missing = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'SMTP_FROM'].filter((k) => !process.env[k]);
  return missing.length ? `email isn't set up on the server (missing ${missing.join(', ')})` : null;
}

// ---------------------------------------------------------------------------
// Loading what a document needs
// ---------------------------------------------------------------------------

async function storedPng(admin, path) {
  if (!path) return null;
  const { data: file, error } = await admin.storage.from('signatures').download(path);
  if (error || !file) {
    console.error(`Image ${path} could not be read:`, error);
    return null;
  }
  return { data: Buffer.from(await file.arrayBuffer()), format: 'png' };
}

/** The signature image and, if one was applied, the stamp: { src, stamp }. */
async function signatureAssets(admin, signatureId) {
  if (!signatureId) return { src: null, stamp: null };
  // select('*') so this works before migration 06 adds stamp_path
  const { data: sig } = await admin.from('signatures').select('*').eq('id', signatureId).maybeSingle();
  if (!sig?.storage_path) return { src: null, stamp: null };
  const [src, stamp] = await Promise.all([storedPng(admin, sig.storage_path), storedPng(admin, sig.stamp_path)]);
  return { src, stamp };
}

async function namesById(admin, ids) {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const { data } = await admin.from('users').select('id, full_name, email').in('id', unique);
  return new Map((data || []).map((u) => [u.id, u.full_name || u.email]));
}

/** The booking with its master list, students, requisition and approvals. */
export async function loadBookingBundle(admin, bookingId) {
  const [{ data: booking, error: bookingError }, { data: masterList }, { data: requisition }, { data: approvals }] =
    await Promise.all([
      admin.from('bookings').select('*').eq('id', bookingId).single(),
      admin.from('master_lists').select('*').eq('booking_id', bookingId).maybeSingle(),
      admin.from('requisitions').select('*').eq('booking_id', bookingId).maybeSingle(),
      admin.from('approvals').select('*').eq('booking_id', bookingId).order('sequence_order', { ascending: true }),
    ]);

  if (bookingError || !booking) throw new Error('the booking could not be found');

  let students = [];
  if (masterList) {
    const { data, error } = await admin
      .from('master_list_students')
      .select('*')
      .eq('master_list_id', masterList.id)
      .order('row_number', { ascending: true });
    if (error) throw new Error('the master list students could not be read');
    students = data || [];
  }

  return { booking, masterList, requisition, approvals: approvals || [], students };
}

/** Welfare's signature on the requisition (falls back to the master-list one). */
async function welfareRequisitionSigner(admin, bundle, names) {
  const welfare = bundle.approvals.find((a) => a.approver_role === 'welfare_head');
  const signatureId = bundle.requisition?.welfare_signature_id || welfare?.signature_id;
  return {
    ...(await signatureAssets(admin, signatureId)),
    name: names.get(welfare?.approver_id) || null,
    date: welfare?.decided_at || null,
  };
}

/**
 * The Director's signature on the requisition — only on bookings where the
 * patron asked for the Director's approval (null otherwise, so the box is
 * left out). Falls back to the Director's master-list signature.
 */
async function directorRequisitionSigner(admin, bundle, names) {
  const director = bundle.approvals.find((a) => a.approver_role === 'director');
  if (!director) return null;
  const signatureId = bundle.requisition?.director_signature_id || director.signature_id;
  return {
    ...(await signatureAssets(admin, signatureId)),
    name: names.get(director.approver_id) || null,
    date: director.decided_at || null,
  };
}

async function kitchenSigner(admin, order) {
  if (!order || order.status !== 'cleared') return null;
  const [assets, names] = await Promise.all([signatureAssets(admin, order.signature_id), namesById(admin, [order.cleared_by])]);
  return { ...assets, name: names.get(order.cleared_by) || null, date: order.cleared_at, note: order.kitchen_note || null };
}

// ---------------------------------------------------------------------------
// Building PDFs
// ---------------------------------------------------------------------------

/**
 * The signed master list bundle. includeRequisition:false (used when Welfare
 * signs) leaves the requisition out — the patron receives it once, from the
 * Kitchen Department, after the kitchen has signed it.
 */
export async function buildApprovedPdf(admin, bundle, { includeRequisition = true } = {}) {
  const signed = bundle.approvals.filter((a) => a.signature_id);
  const [names, assets, headerImage] = await Promise.all([
    namesById(admin, bundle.approvals.map((a) => a.approver_id)),
    Promise.all(signed.map((a) => signatureAssets(admin, a.signature_id))),
    templateHeaderImage(admin, bundle.masterList, bundle.booking).catch((error) => {
      console.error('Template header picture error:', error);
      return null;
    }),
  ]);
  const signatureSrc = {};
  const stampSrc = {};
  const signerNames = {};
  signed.forEach((a, i) => {
    if (assets[i].src) signatureSrc[a.id] = assets[i].src;
    if (assets[i].stamp) stampSrc[a.id] = assets[i].stamp;
  });
  bundle.approvals.forEach((a) => {
    if (names.get(a.approver_id)) signerNames[a.id] = names.get(a.approver_id);
  });

  return renderToBuffer(
    React.createElement(ApprovedFunctionDocument, {
      schoolName: schoolName(),
      ...bundle,
      signatureSrc,
      stampSrc,
      signerNames,
      requisitionSigner: includeRequisition ? await welfareRequisitionSigner(admin, bundle, names) : null,
      requisitionDirector: includeRequisition ? await directorRequisitionSigner(admin, bundle, names) : null,
      kitchen: null,
      includeRequisition,
      headerImage,
    })
  );
}

/** The requisition on its own; includes the kitchen's signature once cleared. */
export async function buildRequisitionPdf(admin, bundle, order) {
  const names = await namesById(admin, bundle.approvals.map((a) => a.approver_id));
  return renderToBuffer(
    React.createElement(RequisitionDocument, {
      booking: bundle.booking,
      masterList: bundle.masterList,
      requisition: bundle.requisition,
      welfare: await welfareRequisitionSigner(admin, bundle, names),
      director: await directorRequisitionSigner(admin, bundle, names),
      kitchen: await kitchenSigner(admin, order),
    })
  );
}

async function storePdf(admin, path, buffer) {
  const { error } = await admin.storage
    .from('documents')
    .upload(path, buffer, { contentType: 'application/pdf', upsert: true });
  if (error) {
    console.error('PDF upload failed:', error);
    throw new Error("the PDF couldn't be saved to storage");
  }
}

// ---------------------------------------------------------------------------
// Email
// ---------------------------------------------------------------------------

/** Emails the patron. Returns { ok, recipient, error }. Never throws. */
async function emailPatron(admin, booking, { subject, text, html, attachments }) {
  const notConfigured = emailNotConfigured();
  if (notConfigured) {
    console.error('Email not sent:', notConfigured);
    return { ok: false, error: notConfigured, settingsProblem: true };
  }

  const { data: patron } = await admin.from('users').select('email').eq('id', booking.club_patron_id).maybeSingle();
  if (!patron?.email) return { ok: false, error: "the patron's account has no email address" };

  const log = (status) =>
    admin
      .from('emails')
      .insert({
        booking_id: booking.id,
        recipient_email: patron.email,
        subject,
        status,
        sent_at: status === 'sent' ? new Date().toISOString() : null,
      })
      .then(({ error }) => error && console.error('Email log failed:', error));

  try {
    await getTransport().sendMail({ from: process.env.SMTP_FROM, to: patron.email, subject, text, html, attachments });
    await log('sent');
    return { ok: true, recipient: patron.email };
  } catch (error) {
    console.error('SMTP send failed:', error);
    await log('failed');
    const settingsProblem = ['EAUTH', 'ETIMEDOUT', 'ECONNECTION', 'ESOCKET', 'ECONNREFUSED', 'EDNS'].includes(error?.code);
    return { ok: false, recipient: patron.email, error: describeEmailError(error), settingsProblem };
  }
}

/**
 * When email fails because of the server's email settings, tell the
 * administrators once a day in plain words (the technical reason is in the
 * server log and in documents_error / pdf_error, never in the browser).
 */
async function alertAdminsAboutEmail(admin, email) {
  if (email.ok || !email.settingsProblem) return;
  const title = 'Emails to patrons are not being sent';
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('title', title)
    .gte('created_at', since);
  if (count) return;
  await notifyUsers(admin, await userIdsWithRole(admin, 'admin'), {
    bookingId: null,
    type: 'system',
    title,
    message:
      'The system could not send emails. Please ask whoever manages the hosting account to check the email settings. Patrons can still download their documents in the portal.',
  });
}

/** The patron's "requisition is on its way" notice (removed once it arrives). */
export const WAITING_FOR_KITCHEN_TITLE = 'Waiting for the requisition form from the Kitchen Dept';

async function patronClubName(admin, booking, masterList) {
  if (masterList?.club_name) return masterList.club_name;
  const { data } = await admin.from('users').select('club_name').eq('id', booking.club_patron_id).maybeSingle();
  return data?.club_name || null;
}

// ---------------------------------------------------------------------------
// Kitchen hand-off
// ---------------------------------------------------------------------------

/**
 * Creates the kitchen order (once per booking) and notifies the kitchen.
 * Returns { ok, created, error }.
 */
export async function dispatchToKitchen(admin, bundle) {
  const { booking, masterList, requisition } = bundle;
  const { data, error } = await admin
    .from('kitchen_orders')
    .upsert({ booking_id: booking.id }, { onConflict: 'booking_id', ignoreDuplicates: true })
    .select('id');

  if (error) {
    if (isMissingSchema(error)) return { ok: false, error: "the Kitchen Department isn't set up yet (database migration 05 has not been run)" };
    console.error('Kitchen dispatch failed:', error);
    return { ok: false, error: "the requisition couldn't be sent to the kitchen" };
  }

  const created = (data || []).length > 0;
  if (created) {
    const kitchenUsers = await userIdsWithRole(admin, 'kitchen');
    const fn = masterList?.function_name || booking.function_name || 'A club function';
    const when = formatDate(masterList?.function_date || booking.booking_date, '');
    const students = requisition?.estimated_students;
    await notifyUsers(admin, kitchenUsers, {
      bookingId: booking.id,
      type: 'kitchen_order',
      title: 'New requisition to clear',
      message:
        `"${fn}"${masterList?.club_name ? ` (${masterList.club_name})` : ''}` +
        `${when ? ` on ${when}` : ''}${students ? ` · ${students} students` : ''}. ` +
        (bundle.approvals.some((a) => a.approver_role === 'director')
          ? 'Approved by the Head of Student Welfare and the Director.'
          : 'Approved by the Head of Student Welfare.'),
    });
    if (kitchenUsers.length === 0) {
      return { ok: true, created, warning: 'there are no Kitchen Department accounts yet, so nobody was notified' };
    }
  }
  return { ok: true, created };
}

/**
 * Head of Student Welfare signed, but the Principal (asked for by the patron)
 * hasn't yet: the requisition follows its normal route to the kitchen now;
 * the signed master list waits for the Principal (processApprovedDocuments).
 */
export async function sendRequisitionToKitchen(bookingId, { actorId = null } = {}) {
  const admin = createAdminClient();
  let bundle;
  try {
    bundle = await loadBookingBundle(admin, bookingId);
  } catch (error) {
    console.error(`Requisition hand-off for ${bookingId}:`, error);
    return { ok: false };
  }
  const { booking, masterList } = bundle;
  const fn = `"${masterList?.function_name || booking.function_name || 'Your function'}"`;

  const kitchen = await dispatchToKitchen(admin, bundle);
  if (kitchen.ok && kitchen.created) {
    await notifyUsers(admin, [booking.club_patron_id], {
      bookingId,
      type: 'kitchen_order',
      title: WAITING_FOR_KITCHEN_TITLE,
      message: `The Kitchen Department will sign the requisition for ${fn} and send it to you here. This notice goes away when it arrives.`,
    });
  }
  if ((!kitchen.ok || kitchen.warning) && actorId) {
    if (!kitchen.ok) console.error(`Requisition hand-off for ${bookingId}:`, kitchen.error);
    await notifyUsers(admin, [actorId], {
      bookingId,
      type: 'approval_processing_failed',
      title: 'Signed — one step needs attention',
      message: kitchen.ok
        ? `${fn}: there is no Kitchen Department account yet, so nobody was told about the requisition.`
        : `${fn}: the requisition didn't reach the Kitchen Department. It will be sent again when the Principal signs.`,
    });
  }
  return { ok: kitchen.ok };
}

// ---------------------------------------------------------------------------
// Final approval pipeline
// ---------------------------------------------------------------------------

/**
 * Runs everything once every stage has signed (the Head of Student Welfare,
 * plus the Principal when the patron asked for the Principal's approval).
 * The kitchen hand-off is safe to repeat: if the requisition already went to
 * the kitchen when Welfare signed, nothing is sent twice.
 *   actorId — who to tell if something needs attention
 *   isRetry — a manual retry: don't repeat the patron's "approved" notice
 *             unless the documents are now available
 * Returns { status, error, kitchen }.
 */
export async function processApprovedDocuments(bookingId, { actorId = null, isRetry = false } = {}) {
  const admin = createAdminClient();
  await setDocumentsStatus(admin, bookingId, 'processing');

  let bundle;
  try {
    bundle = await loadBookingBundle(admin, bookingId);
  } catch (error) {
    const reason = `The documents couldn't be prepared: ${error.message}.`;
    await setDocumentsStatus(admin, bookingId, 'failed', reason);
    return { status: 'failed', error: reason };
  }

  const { booking, masterList } = bundle;
  const fn = `"${masterList?.function_name || booking.function_name || 'Your function'}"`;
  const pdfPath = `${bookingId}/${APPROVED_PDF_NAME}`;

  // Kitchen hand-off and PDF build happen side by side.
  const [kitchen, pdf] = await Promise.all([
    dispatchToKitchen(admin, bundle),
    (async () => {
      try {
        const buffer = await buildApprovedPdf(admin, bundle, { includeRequisition: false });
        await storePdf(admin, pdfPath, buffer);
        await updateBooking(admin, bookingId, { pdf_path: pdfPath });
        return { ok: true, buffer };
      } catch (error) {
        console.error('Approved PDF failed:', error);
        return { ok: false, error: error?.message?.startsWith('the ') ? error.message : 'the PDF could not be created' };
      }
    })(),
  ]);

  let email = { ok: false, error: null };
  if (pdf.ok) {
    const template = functionApprovedTemplate({
      clubName: await patronClubName(admin, booking, masterList),
      functionName: masterList?.function_name || booking.function_name,
      bookingNumber: booking.booking_number,
      functionDate: formatDate(masterList?.function_date || booking.booking_date, ''),
      schoolName: schoolName(),
    });
    email = await emailPatron(admin, booking, {
      ...template,
      attachments: [{ filename: `${booking.booking_number || 'approved'}-signed.pdf`, content: pdf.buffer, contentType: 'application/pdf' }],
    });
  }

  const status = !pdf.ok ? 'failed' : email.ok ? 'ready' : 'email_failed';
  const problems = [];
  if (!pdf.ok) problems.push(`The signed PDF couldn't be created: ${pdf.error}.`);
  if (pdf.ok && !email.ok) problems.push(`The PDF is ready, but it couldn't be emailed: ${email.error}.`);
  if (!kitchen.ok) problems.push(`The kitchen wasn't reached: ${kitchen.error}.`);
  else if (kitchen.warning) problems.push(`Sent to the kitchen, but ${kitchen.warning}.`);
  // Technical detail: server log + documents_error only (never the browser)
  const reason = problems.join(' ') || null;
  if (reason) console.error(`Documents for ${bookingId}:`, reason);

  await setDocumentsStatus(admin, bookingId, status, reason);
  await alertAdminsAboutEmail(admin, email);

  // ── Tell the patron (plain words) ────────────────────────────────────────
  // The requisition is NOT sent now: the patron receives it once, from the
  // Kitchen Department, after the kitchen has signed it (which may already
  // have happened when the Principal signed last).
  let kitchenDone = false;
  if (kitchen.ok && !kitchen.created) {
    const { data: order } = await admin.from('kitchen_orders').select('status').eq('booking_id', bookingId).maybeSingle();
    kitchenDone = order?.status === 'cleared';
  }
  const requisitionLine =
    kitchen.ok && !kitchenDone ? ' Your requisition form will come from the Kitchen Department once they sign it.' : '';
  const signatures = `all ${bundle.approvals.length} signatures`;
  if (status === 'ready') {
    await notifyUsers(admin, [booking.club_patron_id], {
      bookingId,
      type: 'booking_approved',
      title: 'Fully approved',
      message: `${fn} has ${signatures}. The signed master list was emailed to you and is in My Bookings.${requisitionLine}`,
    });
  } else if (status === 'email_failed') {
    await notifyUsers(admin, [booking.club_patron_id], {
      bookingId,
      type: 'booking_approved',
      title: 'Fully approved',
      message: `${fn} has ${signatures}. Download the signed master list from My Bookings.${requisitionLine}`,
    });
  } else if (!isRetry) {
    await notifyUsers(admin, [booking.club_patron_id], {
      bookingId,
      type: 'booking_approved',
      title: 'Fully approved',
      message: `${fn} has ${signatures}. The signed master list is on its way; you'll be notified when it's ready.${requisitionLine}`,
    });
  }
  if (kitchen.ok && kitchen.created) {
    await notifyUsers(admin, [booking.club_patron_id], {
      bookingId,
      type: 'kitchen_order',
      title: WAITING_FOR_KITCHEN_TITLE,
      message: `The Kitchen Department will sign the requisition for ${fn} and send it to you here. This notice goes away when it arrives.`,
    });
  }

  // ── Tell whoever signed / retried if anything needs attention ────────────
  if (reason && actorId) {
    const plain = [];
    if (!pdf.ok) plain.push("The signed master list couldn't be created.");
    if (pdf.ok && !email.ok) plain.push("It couldn't be emailed, but the patron can download it.");
    if (!kitchen.ok) plain.push("It didn't reach the Kitchen Department.");
    else if (kitchen.warning) plain.push('There is no Kitchen Department account yet.');
    await notifyUsers(admin, [actorId], {
      bookingId,
      type: 'approval_processing_failed',
      title: status === 'failed' ? 'Documents need attention' : 'Approved — one step needs attention',
      message: `${fn}: ${plain.join(' ')}${!pdf.ok || !kitchen.ok ? ' You can retry from History.' : ''}`,
    });
  }

  return { status, error: reason, kitchen: kitchen.ok ? 'sent' : 'failed' };
}

// ---------------------------------------------------------------------------
// Kitchen sign-off pipeline
// ---------------------------------------------------------------------------

/** Builds the kitchen-signed requisition and sends it to the patron. */
export async function processKitchenDocuments(orderId, { actorId = null, isRetry = false } = {}) {
  const admin = createAdminClient();
  const { data: order } = await admin.from('kitchen_orders').select('*').eq('id', orderId).maybeSingle();
  if (!order) return { status: 'failed', error: 'The kitchen order could not be found.' };
  if (order.status !== 'cleared') return { status: 'failed', error: 'This requisition has not been cleared yet.' };

  await setKitchenPdfStatus(admin, orderId, 'processing');

  let bundle;
  try {
    bundle = await loadBookingBundle(admin, order.booking_id);
  } catch (error) {
    const reason = `The signed requisition couldn't be prepared: ${error.message}.`;
    await setKitchenPdfStatus(admin, orderId, 'failed', reason);
    return { status: 'failed', error: reason };
  }

  const { booking, masterList } = bundle;
  const fn = `"${masterList?.function_name || booking.function_name || 'Your function'}"`;
  const path = `${booking.id}/${KITCHEN_PDF_NAME}`;

  let buffer;
  try {
    buffer = await buildRequisitionPdf(admin, bundle, order);
    await storePdf(admin, path, buffer);
    await updateBooking(admin, booking.id, { kitchen_pdf_path: path });
  } catch (error) {
    console.error('Kitchen PDF failed:', error);
    const reason = `The signed requisition couldn't be created: ${error?.message?.startsWith('the ') ? error.message : 'the PDF could not be created'}.`;
    await setKitchenPdfStatus(admin, orderId, 'failed', reason);
    if (!isRetry) {
      await notifyUsers(admin, [booking.club_patron_id], {
        bookingId: booking.id,
        type: 'kitchen_cleared',
        title: 'Kitchen cleared your requisition',
        message: `The Kitchen Department has signed the requisition for ${fn}. It's still being prepared; you'll be notified when it arrives.`,
      });
    }
    if (actorId) {
      await notifyUsers(admin, [actorId], {
        bookingId: booking.id,
        type: 'approval_processing_failed',
        title: 'Signed requisition not ready',
        message: `${fn}: the signed requisition couldn't be created. You can retry from Cleared.`,
      });
    }
    return { status: 'failed', error: reason };
  }

  const template = kitchenClearedTemplate({
    clubName: await patronClubName(admin, booking, masterList),
    functionName: masterList?.function_name || booking.function_name,
    bookingNumber: booking.booking_number,
    functionDate: formatDate(masterList?.function_date || booking.booking_date, ''),
    kitchenNote: order.kitchen_note,
    welfareNote: bundle.requisition?.welfare_note || null,
    schoolName: schoolName(),
  });
  const email = await emailPatron(admin, booking, {
    ...template,
    attachments: [{ filename: `${booking.booking_number || 'requisition'}-kitchen-signed.pdf`, content: buffer, contentType: 'application/pdf' }],
  });

  const status = email.ok ? 'ready' : 'email_failed';
  // Technical detail: server log + pdf_error only (never the browser)
  const reason = email.ok ? null : `The signed requisition is ready, but it couldn't be emailed: ${email.error}.`;
  if (reason) console.error(`Kitchen documents for ${booking.id}:`, reason);
  await setKitchenPdfStatus(admin, orderId, status, reason);
  await alertAdminsAboutEmail(admin, email);

  // The requisition has arrived: remove the "waiting for the Kitchen" notice
  const { error: clearWaitingError } = await admin
    .from('notifications')
    .delete()
    .eq('user_id', booking.club_patron_id)
    .eq('booking_id', booking.id)
    .eq('title', WAITING_FOR_KITCHEN_TITLE);
  if (clearWaitingError) console.error('Could not remove the waiting notice:', clearWaitingError);

  await notifyUsers(admin, [booking.club_patron_id], {
    bookingId: booking.id,
    type: 'kitchen_cleared',
    title: 'Your requisition form is here',
    message: email.ok
      ? `The Kitchen Department has signed the requisition for ${fn}. It was emailed to you and is in My Bookings.`
      : `The Kitchen Department has signed the requisition for ${fn}. Download it from My Bookings.`,
  });

  if (reason && actorId) {
    await notifyUsers(admin, [actorId], {
      bookingId: booking.id,
      type: 'approval_processing_failed',
      title: 'Signed — not emailed',
      message: `${fn}: the patron can download the signed requisition from their portal.`,
    });
  }

  return { status, error: reason };
}
