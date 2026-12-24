// emails/FunctionApprovedTemplate.js
// "Function approved" email: the signed master list is attached. The
// requisition follows separately, from the Kitchen Department, once signed.

import { emailHtml, escapeHtml } from '@/emails/layout';

export function functionApprovedTemplate({ clubName, functionName, bookingNumber, functionDate, schoolName }) {
  const name = functionName || 'Your function';
  const subject = `Approved: ${name} (${bookingNumber || 'club function'})`;
  const greeting = `Dear ${clubName || 'Club Patron'},`;

  const text = `${greeting}

"${name}" has been fully approved by all of its approvers.

Function: ${name}
Booking number: ${bookingNumber || '—'}${functionDate ? `\nDate: ${functionDate}` : ''}

The signed Master List is attached. Your Requisition Form has been sent to
the Kitchen Department; you will receive it, signed, once they clear it.

Regards,
Student Welfare Office
${schoolName}`;

  const html = emailHtml({
    schoolName,
    greeting,
    intro: `<strong>${escapeHtml(name)}</strong> has been <strong style="color:#0245A5;">fully approved</strong> by all of its approvers.`,
    rows: [
      ['Function', name],
      ['Booking number', bookingNumber, { mono: true }],
      ['Date', functionDate],
    ],
    outro:
      'The signed Master List is attached. Your Requisition Form has been sent to the Kitchen Department; you will receive it, signed, once they clear it.',
  });

  return { subject, text, html };
}
