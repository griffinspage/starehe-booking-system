'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useCallback, useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { LuLayoutDashboard, LuClipboardCheck, LuHistory, LuSignature, LuBellRing } from 'react-icons/lu';
import PortalSidebar from '@/components/layout/PortalSidebar';
import { ROLE_LABELS } from '@/utils/approvalStages';

const POLL_MS = 60 * 1000;
// Navigating between portal pages re-counts at most this often.
const NAV_REFRESH_MS = 30 * 1000;

export default function ApprovalSidebar({ stage, role, name }) {
  const [counts, setCounts] = useState(() => peekCached('/api/approvals/dashboard?summary=1') || { pendingCount: 0, unreadCount: 0 });
  const pathname = usePathname();
  const base = `/approvals/${stage}`;

  const lastRefresh = useRef(0);

  const refreshCounts = useCallback(async () => {
    lastRefresh.current = Date.now();
    try {
      const { res, data } = await fetchCached('/api/approvals/dashboard?summary=1');
      if (res.ok) setCounts(data);
    } catch {
      /* badges are best-effort */
    }
  }, []);

  // Refresh on navigation, on actions elsewhere in the portal, and periodically.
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
        { href: base, label: 'Dashboard', icon: LuLayoutDashboard, exact: true },
        { href: `${base}/queue`, label: 'Approval Queue', icon: LuClipboardCheck, badge: counts.pendingCount, accent: true },
        { href: `${base}/history`, label: 'History', icon: LuHistory },
      ],
    },
    {
      title: 'General',
      items: [
        { href: `${base}/signature`, label: 'Signature & Stamp', icon: LuSignature },
        { href: `${base}/notifications`, label: 'Notifications', icon: LuBellRing, badge: counts.unreadCount },
      ],
    },
  ];

  return (
    <PortalSidebar
      portalLabel="Approval Portal"
      sections={sections}
      user={{ name: name || 'Approver', detail: ROLE_LABELS[role] }}
    />
  );
}
