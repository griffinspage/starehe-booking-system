'use client';

// lib/notify.js
// One way to show in-app messages: a short title, an optional line of
// detail, and the right tone. Use instead of calling react-hot-toast directly.
//
//   notify.success('Booking confirmed', 'Reference SBMS-2026-000123.')
//   notify.error("Couldn't save the master list", data.error)
//   notify.network()                       // connection problems
//   notify.fromResponse(data, "Couldn't load bookings")

import toast from 'react-hot-toast';
import AppToast from '@/components/ui/AppToast';

const DURATION = { success: 4000, info: 5000, warning: 6000, error: 7000 };

function show(tone, title, description, options = {}) {
  const { id, duration } = options;
  return toast.custom((t) => <AppToast t={t} tone={tone} title={title} description={description} />, {
    id,
    duration: duration ?? DURATION[tone],
  });
}

const notify = {
  success: (title, description, options) => show('success', title, description, options),
  info: (title, description, options) => show('info', title, description, options),
  warning: (title, description, options) => show('warning', title, description, options),
  error: (title, description, options) => show('error', title, description, options),

  /** The browser couldn't reach the server. Shown once even if several requests fail. */
  network: () =>
    show('error', 'Connection problem', "We couldn't reach the server. Check your internet connection and try again.", {
      id: 'network-error',
    }),

  /** A failed API call: the server's own explanation when it gave one. */
  fromResponse: (data, title) => show('error', title, data?.error || 'Please try again in a moment.'),

  dismiss: (id) => toast.dismiss(id),
};

export default notify;
