'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useRouter } from 'next/navigation';
import clsx from 'clsx';
import { LuLogOut, LuMenu, LuX } from 'react-icons/lu';
import { createClient } from '@/lib/supabase/client';
import { clearClientCache } from '@/lib/clientCache';

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '·';
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export function Crest({ size = 36, className }) {
  return (
    <span
      className={clsx('flex shrink-0 items-center justify-center rounded-lg bg-white p-1', className)}
      style={{ width: size, height: size }}
    >
      <Image src="/brand/starehe-crest.png" alt="Starehe crest" width={138} height={171} className="h-full w-auto" priority />
    </span>
  );
}

/**
 * Dark sidebar shared by every portal (patron, approver, admin).
 *
 * Props:
 *   portalLabel — e.g. "Club Patron"
 *   sections    — [{ title, items: [{ href, label, icon, exact?, badge?, accent? }] }]
 *   user        — { name, detail }
 */
export default function PortalSidebar({ portalLabel, sections, user }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const router = useRouter();

  const hasAlert = sections.some((s) => s.items.some((i) => i.accent && i.badge > 0));

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    clearClientCache();
    router.push('/patron/login');
    router.refresh();
  }

  function isActive({ href, exact }) {
    if (exact) return pathname === href;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-white/5 bg-night px-4 py-3 text-white lg:hidden">
        <div className="flex items-center gap-2.5">
          <Crest size={30} />
          <div className="leading-tight">
            <p className="font-display text-sm font-semibold">Starehe SBMS</p>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-400">{portalLabel}</p>
          </div>
        </div>
        <button
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          className="relative rounded-lg p-2 text-white/70 hover:bg-white/5 hover:text-white"
        >
          <LuMenu className="h-5 w-5" />
          {hasAlert && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-ember" />}
        </button>
      </div>

      {open && <div className="fixed inset-0 z-40 bg-night/60 lg:hidden" onClick={() => setOpen(false)} />}

      <aside
        className={clsx(
          'fixed inset-y-0 left-0 z-50 flex w-64 shrink-0 flex-col bg-night text-white/60 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0',
          open ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        <div className="flex items-center justify-between px-5 pb-6 pt-6">
          <Link href={sections[0]?.items[0]?.href || '/'} className="flex items-center gap-3" onClick={() => setOpen(false)}>
            <Crest />
            <div className="leading-tight">
              <p className="font-display text-[15px] font-semibold text-white">Starehe SBMS</p>
              <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-400">{portalLabel}</p>
            </div>
          </Link>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="rounded-lg p-1.5 text-white/50 hover:bg-white/5 hover:text-white lg:hidden"
          >
            <LuX className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4">
          {sections.map((section) => (
            <div key={section.title}>
              <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/30">{section.title}</p>
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const active = isActive(item);
                  const Icon = item.icon;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={() => setOpen(false)}
                        aria-current={active ? 'page' : undefined}
                        className={clsx(
                          'group relative flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors duration-150',
                          active ? 'bg-white/[0.07] text-white' : 'hover:bg-white/[0.04] hover:text-white'
                        )}
                      >
                        {active && <span className="absolute inset-y-2 -left-3 w-[3px] rounded-r-full bg-ember" />}
                        <Icon className={clsx('h-[17px] w-[17px] shrink-0', active ? 'text-white' : 'text-white/45 group-hover:text-white/80')} />
                        <span className="flex-1 truncate">{item.label}</span>
                        {item.badge > 0 && (
                          <span
                            className={clsx(
                              'min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-bold',
                              item.accent ? 'bg-ember text-white' : 'bg-white/10 text-white'
                            )}
                          >
                            {item.badge > 99 ? '99+' : item.badge}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/5 p-3">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-semibold text-white">
              {initials(user?.name)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-[13px] font-semibold text-white">{user?.name || 'Signed in'}</p>
              {user?.detail && <p className="truncate text-[11px] text-white/45">{user.detail}</p>}
            </div>
            <button
              onClick={handleLogout}
              aria-label="Sign out"
              title="Sign out"
              className="rounded-lg p-2 text-white/45 transition-colors hover:bg-ember/15 hover:text-ember-300"
            >
              <LuLogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
