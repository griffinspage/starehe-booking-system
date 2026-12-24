// lib/publicMessages.js
// What the browser is allowed to see when documents go wrong.
//
// The detailed reason for a failure (SMTP codes, storage errors, missing
// settings…) is stored in bookings.documents_error / kitchen_orders.pdf_error
// for the server logs and the administrator only. It is NEVER sent to the
// browser: screens get the short, plain message below, chosen by status.

const MESSAGES = {
  approved: {
    failed: "The signed documents couldn't be created. Please try again.",
    email_failed: "Ready to download — the email didn't go through.",
  },
  kitchen: {
    failed: "The signed requisition couldn't be created. Please try again.",
    email_failed: "Ready to download — the email didn't go through.",
  },
};

/** Plain message for a documents status, or null when nothing went wrong. */
export function documentsMessage(kind, status) {
  return MESSAGES[kind]?.[status] || null;
}

/** A booking row without server-only fields, safe to send to the browser. */
export function publicBooking(booking) {
  if (!booking || typeof booking !== 'object') return booking;
  // eslint-disable-next-line no-unused-vars
  const { documents_error, ...rest } = booking;
  return rest;
}
