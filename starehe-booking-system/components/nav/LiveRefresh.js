'use client';

// components/nav/LiveRefresh.js
// Keeps a server-rendered page up to date while it is open: re-renders it
// every `intervalMs` (only while the tab is visible) and as soon as the user
// comes back to the tab. Renders nothing.
//
// Used on the patron dashboard so patrons see each approver's signature
// arrive without reloading. Pass active={false} when there is nothing that
// can change, so idle pages make no requests at all.

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function LiveRefresh({ active = true, intervalMs = 15000 }) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return undefined;

    const refresh = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    const timer = setInterval(refresh, intervalMs);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [active, intervalMs, router]);

  return null;
}
