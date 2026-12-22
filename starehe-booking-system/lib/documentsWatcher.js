'use client';

// lib/documentsWatcher.js
// After a signature that triggers document work in the background (final
// approval, kitchen sign-off), follow it and report what actually happened.
//
//   watchDocuments({ bookingId, kind: 'approved' | 'kitchen', functionName, onSettled })
//
// One message per booking, updated in place: "Sending…" → the real outcome
// (delivered / emailed failed but downloadable / failed, with Retry).
// It keeps running if the person moves to another page; if it takes
// unusually long it says so, and the result still arrives as a notification.

import notify from '@/lib/notify';
import { clearClientCache } from '@/lib/clientCache';

const active = new Map(); // `${kind}:${bookingId}` → stop()
const POLL_MS = [1500, 2000, 2500, 3000]; // then every 3 s
const GIVE_UP_MS = 2 * 60 * 1000;

const COPY = {
  approved: {
    working: ['Sending the signed documents', 'Emailing the patron and sending the requisition to the kitchen…'],
    ready: ['Documents delivered', 'The signed master list and requisition were emailed to the patron, and the kitchen has the requisition.'],
    emailFailed: ['Approved — email not delivered', 'The patron can download the signed documents from their portal.'],
    failed: ["Approved — documents didn't go out", 'Your approval is saved.'],
  },
  kitchen: {
    working: ['Sending the signed requisition', 'Emailing the kitchen-signed copy to the patron…'],
    ready: ['Sent to the patron', 'The kitchen-signed requisition was emailed to the patron.'],
    emailFailed: ['Cleared — email not delivered', 'The patron can download the signed requisition from their portal.'],
    failed: ["Cleared — signed copy didn't go out", 'Your sign-off is saved.'],
  },
};

async function readStatus(bookingId, kind) {
  const res = await fetch(`/api/documents/status?bookingId=${encodeURIComponent(bookingId)}&kind=${kind}`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`status ${res.status}`);
  return res.json();
}

export async function retryDocuments({ bookingId, kind = 'approved', functionName, onSettled }) {
  try {
    const res = await fetch('/api/documents/retry', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId, kind }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      notify.fromResponse(data, "Couldn't retry");
      return;
    }
    watchDocuments({ bookingId, kind, functionName, onSettled });
  } catch {
    notify.network();
  }
}

export function watchDocuments({ bookingId, kind = 'approved', functionName, onSettled }) {
  const key = `${kind}:${bookingId}`;
  active.get(key)?.();

  const copy = COPY[kind] || COPY.approved;
  const id = `documents-${key}`;
  const subject = functionName ? `“${functionName}”` : null;
  const startedAt = Date.now();
  let attempt = 0;
  let timer = null;
  let stopped = false;
  let networkErrors = 0;

  notify.progress(copy.working[0], subject ? `${subject} — ${copy.working[1]}` : copy.working[1], { id });

  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    active.delete(key);
  };
  active.set(key, stop);

  const finish = (result) => {
    stop();
    clearClientCache('/api/approvals');
    clearClientCache('/api/kitchen');
    clearClientCache('/api/bookings');
    onSettled?.(result);
  };

  const retry = () => retryDocuments({ bookingId, kind, functionName, onSettled });

  async function tick() {
    if (stopped) return;
    try {
      const result = await readStatus(bookingId, kind);
      networkErrors = 0;

      if (result.status === 'ready') {
        notify.success(copy.ready[0], subject ? `${subject}: ${copy.ready[1]}` : copy.ready[1], { id, duration: 6000 });
        return finish(result);
      }
      if (result.status === 'email_failed') {
        notify.warning(copy.emailFailed[0], [copy.emailFailed[1], result.error].filter(Boolean).join(' '), {
          id,
          duration: 15000,
          action: { label: 'Try the email again', onClick: retry },
        });
        return finish(result);
      }
      if (result.status === 'failed') {
        notify.error(copy.failed[0], [copy.failed[1], result.error].filter(Boolean).join(' '), {
          id,
          duration: 20000,
          action: { label: 'Retry now', onClick: retry },
        });
        return finish(result);
      }
    } catch {
      networkErrors += 1;
    }

    if (Date.now() - startedAt > GIVE_UP_MS || networkErrors >= 5) {
      notify.info(
        'Still working on it',
        "This is taking longer than usual. You'll get a notification as soon as the documents are sent.",
        { id, duration: 8000 }
      );
      return finish({ status: 'processing' });
    }

    timer = setTimeout(tick, POLL_MS[Math.min(attempt++, POLL_MS.length - 1)]);
  }

  timer = setTimeout(tick, POLL_MS[attempt++]);
  return stop;
}
