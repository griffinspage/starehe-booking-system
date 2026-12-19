'use client';

import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { CREST_DATA_URI, CREST_WIDTH, CREST_HEIGHT } from '@/components/brand/crestDataUri';

/**
 * Branded loading state: the school crest with a gentle pulse and a
 * progress bar. If loading drags on (slow connection), a reassuring
 * message appears instead of leaving the user staring at a blank page.
 *
 * variant:
 *   "screen" — fills the viewport (route-level loading.js)
 *   "page"   — fills the content area inside a portal layout
 *   "inline" — compact, for a card or section
 */
export default function BrandLoader({ variant = 'page', label = 'Loading', slowAfterMs = 6000 }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), slowAfterMs);
    return () => clearTimeout(timer);
  }, [slowAfterMs]);

  const crestSize = variant === 'inline' ? 44 : variant === 'screen' ? 88 : 72;

  return (
    <div
      role="status"
      aria-live="polite"
      className={clsx(
        'flex flex-col items-center justify-center text-center',
        variant === 'screen' && 'min-h-screen bg-surface-muted px-6',
        variant === 'page' && 'min-h-[60vh] px-6',
        variant === 'inline' && 'py-10'
      )}
    >
      <div className="crest-breathe rounded-2xl bg-white p-3 shadow-card ring-1 ring-border">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={CREST_DATA_URI}
          alt="Starehe crest"
          width={Math.round((crestSize * CREST_WIDTH) / CREST_HEIGHT)}
          height={crestSize}
          style={{ height: crestSize, width: 'auto' }}
        />
      </div>

      {variant !== 'inline' && (
        <p className="mt-5 font-display text-base font-semibold tracking-wide text-navy-900">
          Starehe Booking Management System
        </p>
      )}

      <div className="mt-4 h-1 w-40 overflow-hidden rounded-full bg-navy-100" aria-hidden="true">
        <div className="loader-bar h-full w-1/3 rounded-full bg-gold-500" />
      </div>

      <p className="mt-3 text-xs font-medium text-ink-muted">{label}…</p>

      {slow && (
        <p className="mt-2 max-w-xs text-xs text-ink-faint animate-fade-in-up">
          This is taking longer than usual — your connection may be slow. Please hold on.
        </p>
      )}
    </div>
  );
}
