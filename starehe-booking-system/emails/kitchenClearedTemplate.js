// emails/kitchenClearedTemplate.js
// Sent when the Kitchen Department signs the requisition form.

import { emailHtml, escapeHtml } from '@/emails/layout';

export function kitchenClearedTemplate({ clubName, functionName, bookingNumber, functionDate, kitchenNote, welfareNote, schoolName }) {
  const name = functionName || 'Your function';
  const subject = `Kitchen cleared: ${name} (${bookingNumber || 'club function'})`;
  const greeting = `Dear ${clubName || 'Club Patron'},`;

  const text = `${greeting}

The Kitchen Department has cleared and signed the requisition form for "${name}".

Function: ${name}
Booking number: ${bookingNumber || '—'}${functionDate ? `\nDate: ${functionDate}` : ''}${welfareNote ? `\nNote from the Head of Student Welfare: ${welfareNote}` : ''}${kitchenNote ? `\nKitchen note: ${kitchenNote}` : ''}

The requisition form, now signed by the Kitchen Department, is attached.

Regards,
Kitchen Department
${schoolName}`;

  const html = emailHtml({
    schoolName,
    signOff: 'Kitchen Department',
    greeting,
    intro: `The Kitchen Department has <strong style="color:#0245A5;">cleared and signed</strong> the requisition form for <strong>${escapeHtml(name)}</strong>.`,
    rows: [
      ['Function', name],
      ['Booking number', bookingNumber, { mono: true }],
      ['Date', functionDate],
      ['Note from Student Welfare', welfareNote],
      ['Kitchen note', kitchenNote],
    ],
    outro: 'The requisition form, now signed by the Kitchen Department, is attached.',
  });

  return { subject, text, html };
}
