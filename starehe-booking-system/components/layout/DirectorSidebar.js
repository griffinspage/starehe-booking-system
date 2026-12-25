'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  LuLayoutDashboard,
  LuListChecks,
  LuShieldCheck,
  LuCalendarRange,
  LuPenLine,
  LuSignature,
  LuBellRing,
} from 'react-icons/lu';
import PortalSidebar from '@/components/layout/PortalSidebar';
import { peekCached, fetchCached } from '@/lib/clientCache';

const POLL_MS = 60 * 1000;
const NAV_REFRESH_MS = 30 * 1000;
const SUMMARY_URL = '/api/approvals/dashboard?summary=1';

export default function DirectorSidebar({ user }) {
  // Badges: functions waiting for the Director's signature, unread notifications
  const [counts, setCounts] = useState(() => peekCached(SUMMARY_URL) || { pendingCount: 0, unreadCount: 0 });
  const pathname = usePathname();
  const lastRefresh = useRef(0);

  const refreshCounts = useCallback(async () => {
    lastRefresh.current = Date.now();
    try {
      const { res, data } = await fetchCached(SUMMARY_URL);
      if (res.ok) setCounts(data);
    } catch {
      /* badges are best-effort */
    }
  }, []);

  useEffect(() => {
    if (Date.now() - lastRefresh.current > NAV_REFRESH_MS) refreshCounts();
  }, [pathname, refreshCounts]);

  useEffect(() => {
    const onChange = () => refreshCounts();
    window.addEventListener('approvals:changed', onChange);
    window.addEventListener('notifications:changed', onChange);
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') refreshCounts();
    }, POLL_MS);
    return () => {
      window.removeEventListener('approvals:changed', onChange);
      window.removeEventListener('notifications:changed', onChange);
      clearInterval(timer);
    };
  }, [refreshCounts]);

  const sections = [
    {
      title: 'Menu',
      items: [
        { href: '/director', label: 'Overview', icon: LuLayoutDashboard, exact: true },
        { href: '/director/approvals', label: 'Approvals', icon: LuPenLine, badge: counts.pendingCount, accent: true },
        { href: '/director/bookings', label: 'All Bookings', icon: LuListChecks },
        { href: '/director/clubs', label: 'Clubs', icon: LuShieldCheck },
      ],
    },
    {
      title: 'Settings',
      items: [
        { href: '/director/terms', label: 'Term Dates', icon: LuCalendarRange },
        { href: '/director/signature', label: 'Signature & Stamp', icon: LuSignature },
        { href: '/director/notifications', label: 'Notifications', icon: LuBellRing, badge: counts.unreadCount },
      ],
    },
  ];

  return <PortalSidebar portalLabel="Director" sections={sections} user={user} />;
}
