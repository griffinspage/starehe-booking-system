'use client';

// One Back button for the whole system.
//
//  - href: where "back" goes when there is no in-app page to return to
//    (a new tab, a reload, a link from an email). Always required, so the
//    button never does nothing.
//  - smart (default true): if this tab came from another page in the system,
//    use the browser's history instead, which keeps the previous page's
//    scroll position and filters. Set smart={false} for fixed links like Home.
//
// It renders a real link, so it is prefetched, works with the keyboard, and
// can be opened in a new tab.

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { LuArrowLeft } from 'react-icons/lu';
import { canGoBackInApp } from '@/lib/navHistory';

const VARIANTS = {
  light:
    'border-border bg-white text-ink-muted shadow-sm hover:border-navy-200 hover:bg-navy-50 hover:text-navy-700 focus-visible:ring-navy-500/40',
  dark: 'border-white/15 bg-white/5 text-white/70 hover:border-white/30 hover:bg-white/10 hover:text-white focus-visible:ring-white/40',
};

const ICON_VARIANTS = {
  light: 'bg-surface-muted text-ink-muted group-hover:bg-navy-600 group-hover:text-white',
  dark: 'bg-white/10 text-white/80 group-hover:bg-white group-hover:text-night',
};

export default function BackButton({ href, label = 'Back', smart = true, variant = 'light', className }) {
  const router = useRouter();

  function handleClick(e) {
    // Let ctrl/cmd/shift/middle-click open the fallback page in a new tab.
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (smart && canGoBackInApp()) {
      e.preventDefault();
      router.back();
    }
  }

  return (
    <Link
      href={href}
      onClick={handleClick}
      aria-label={label === 'Back' ? 'Go back' : label}
      className={clsx(
        'group inline-flex w-fit items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2',
        VARIANTS[variant],
        className
      )}
    >
      <span
        className={clsx(
          'flex h-7 w-7 items-center justify-center rounded-full transition-all duration-200 group-hover:-translate-x-0.5',
          ICON_VARIANTS[variant]
        )}
      >
        <LuArrowLeft className="h-4 w-4" />
      </span>
      {label}
    </Link>
  );
}
