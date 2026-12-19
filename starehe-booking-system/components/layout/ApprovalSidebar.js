'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import clsx from 'clsx';
import {
  LuLayoutDashboard,
  LuClipboardCheck,
  LuHistory,
  LuSignature,
  LuBellRing,
  LuLogOut,
  LuMenu,
  LuX,
} from 'react-icons/lu';
import { createClient } from '@/lib/supabase/client';
import { ROLE_LABELS } from '@/utils/approvalStages';

const POLL_MS = 60 * 1000;

function Crest({ size = 36 }) {
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-lg bg-white p-1 shadow-sm"
      style={{ width: size, height: size }}
    >
      <Image src="/brand/starehe-crest.png" alt="Starehe crest" width={138} height={171} className="h-full w-auto" />
    </span>
  );
}

export default function ApprovalSidebar({ stage, role, name }) {
  const [open, setOpen] = useState(false);
  const [counts, setCounts] = useState({ pendingCount: 0, unreadCount: 0 });
  const pathname = usePathname();
  const router = useRouter();
  const base = `/approvals/${stage}`;

  const navItems = [
    { href: base, label: 'Dashboard', icon: LuLayoutDashboard, exact: true },
    { href: `${base}/queue`, label: 'Approval Queue', icon: LuClipboardCheck, badge: counts.pendingCount, tone: 'gold' },
    { href: `${base}/history`, label: 'History', icon: LuHistory },
    { href: `${base}/signature`, label: 'My Signature', icon: LuSignature },
    { href: `${base}/notifications`, label: 'Notifications', icon: LuBellRing, badge: counts.unreadCount },
  ];

  const refreshCounts = useCallback(async () => {
    try {
      const res = await fetch('/api/approvals/dashboard?summary=1', { cache: 'no-store' });
      if (res.ok) setCounts(await res.json());
    } catch {
      /* badges are best-effort */
    }
  }, []);

  // Refresh on navigation, on actions elsewhere in the portal, and periodically.
  useEffect(() => {
    refreshCounts();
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

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push('/patron/login');
  }

  return (
    <>
      {/* Mobile top bar */}
      <div className="flex items-center justify-between border-b border-navy-800 bg-navy-900 px-4 py-3 text-white lg:hidden">
        <div className="flex items-center gap-2.5">
          <Crest size={30} />
          <span className="font-display text-sm font-semibold tracking-wide text-white">Approval Portal</span>
        </div>
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="relative rounded-lg p-2 text-slate-300 hover:bg-navy-800 hover:text-white"
        >
          <LuMenu className="h-5 w-5" />
          {counts.pendingCount > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-gold-400" />}
        </button>
      </div>

      {open && (
        <div className="fixed inset-0 z-40 bg-navy-950/70 backdrop-blur-xs lg:hidden" onClick={() => setOpen(false)} />
      )}

      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-navy-800 bg-navy-900 text-slate-300 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center justify-between border-b border-navy-800/80 px-5 py-5">
          <div className="flex items-center gap-3">
            <Crest />
            <div>
              <p className="font-display text-base font-bold leading-tight tracking-wide text-white">Starehe SBMS</p>
              <p className="text-[11px] font-medium uppercase tracking-wider text-gold-400">Approval Portal</p>
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-navy-800 hover:text-white lg:hidden"
          >
            <LuX className="h-5 w-5" />
          </button>
        </div>

        <div className="mx-3 mt-4 rounded-lg border border-navy-800 bg-navy-800/40 px-3.5 py-3">
          <p className="truncate text-sm font-semibold text-white">{name || 'Approver'}</p>
          <p className="text-[11px] font-medium text-gold-400">{ROLE_LABELS[role]}</p>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map(({ href, label, icon: Icon, exact, badge, tone }) => {
            const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                className={clsx(
                  'group relative flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-xs font-semibold tracking-wide transition-all duration-150',
                  active ? 'bg-navy-800/90 text-white shadow-sm' : 'text-slate-400 hover:bg-navy-800/50 hover:text-slate-200'
                )}
              >
                {active && <span className="absolute bottom-1.5 left-0 top-1.5 w-1 rounded-r-full bg-gold-400" />}
                <Icon
                  className={clsx(
                    'h-[18px] w-[18px] transition-colors',
                    active ? 'text-gold-400' : 'text-slate-400 group-hover:text-slate-200'
                  )}
                />
                <span className="flex-1">{label}</span>
                {badge > 0 && (
                  <span
                    className={clsx(
                      'min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold',
                      tone === 'gold' ? 'bg-gold-500 text-navy-950' : 'bg-navy-600 text-white'
                    )}
                  >
                    {badge > 99 ? '99+' : badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-navy-800/80 p-3">
          <button
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-xs font-semibold text-rose-400 transition-colors hover:bg-rose-500/10 hover:text-rose-300"
          >
            <LuLogOut className="h-[18px] w-[18px]" />
            Sign Out
          </button>
        </div>
      </aside>
    </>
  );
}
