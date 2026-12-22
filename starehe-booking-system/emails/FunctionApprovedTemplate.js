// emails/FunctionApprovedTemplate.js
// "Function approved" email: the signed master list + requisition are attached.

import { emailHtml, escapeHtml } from '@/emails/layout';

export function functionApprovedTemplate({ clubName, functionName, bookingNumber, functionDate, schoolName }) {
  const name = functionName || 'Your function';
  const subject = `Approved: ${name} (${bookingNumber || 'club function'})`;
  const greeting = `Dear ${clubName || 'Club Patron'},`;

  const text = `${greeting}

"${name}" has been fully approved by all five approvers.

Function: ${name}
Booking number: ${bookingNumber || '—'}${functionDate ? `\nDate: ${functionDate}` : ''}

The signed Master List and Requisition Form are attached. The requisition
has also been sent to the Kitchen Department; you will receive their signed
copy once they clear it.

Regards,
Student Welfare Office
${schoolName}`;

  const html = emailHtml({
    schoolName,
    greeting,
    intro: `<strong>${escapeHtml(name)}</strong> has been <strong style="color:#0245A5;">fully approved</strong> by all five approvers.`,
    rows: [
      ['Function', name],
      ['Booking number', bookingNumber, { mono: true }],
      ['Date', functionDate],
    ],
    outro:
      'The signed Master List and Requisition Form are attached. The requisition has also been sent to the Kitchen Department; you will receive their signed copy once they clear it.',
  });

  return { subject, text, html };
}
