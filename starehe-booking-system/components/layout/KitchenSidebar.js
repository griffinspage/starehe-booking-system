'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LuChefHat, LuClipboardCheck, LuSignature, LuBellRing } from 'react-icons/lu';
import PortalSidebar from '@/components/layout/PortalSidebar';

const SUMMARY_URL = '/api/kitchen/orders?summary=1';
const POLL_MS = 60 * 1000;
const NAV_REFRESH_MS = 30 * 1000;

export default function KitchenSidebar({ user }) {
  const [counts, setCounts] = useState(() => peekCached(SUMMARY_URL) || { pendingCount: 0, unreadCount: 0 });
  const pathname = usePathname();
  const lastRefresh = useRef(0);

  const refresh = useCallback(async () => {
    lastRefresh.current = Date.now();
    try {
      const { res, data } = await fetchCached(SUMMARY_URL);
      if (res.ok) setCounts(data);
    } catch {
      /* badges are best-effort */
    }
  }, []);

  useEffect(() => {
    if (Date.now() - lastRefresh.current > NAV_REFRESH_MS) refresh();
  }, [pathname, refresh]);

  useEffect(() => {
    const onChange = () => refresh();
    window.addEventListener('kitchen:changed', onChange);
    window.addEventListener('notifications:changed', onChange);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, POLL_MS);
    return () => {
      window.removeEventListener('kitchen:changed', onChange);
      window.removeEventListener('notifications:changed', onChange);
      clearInterval(timer);
    };
  }, [refresh]);

  const sections = [
    {
      title: 'Menu',
      items: [
        { href: '/kitchen', label: 'Requisitions', icon: LuChefHat, exact: true, badge: counts.pendingCount, accent: true },
        { href: '/kitchen/cleared', label: 'Cleared', icon: LuClipboardCheck },
      ],
    },
    {
      title: 'General',
      items: [
        { href: '/kitchen/signature', label: 'Signature & Stamp', icon: LuSignature },
        { href: '/kitchen/notifications', label: 'Notifications', icon: LuBellRing, badge: counts.unreadCount },
      ],
    },
  ];

  return <PortalSidebar portalLabel="Kitchen Department" sections={sections} user={user} />;
}
