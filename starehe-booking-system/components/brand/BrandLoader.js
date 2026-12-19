'use client';

import { useEffect, useState } from 'react';
import { CREST_DATA_URI, CREST_WIDTH, CREST_HEIGHT } from '@/components/brand/crestDataUri';
import { PageSkeleton, ListSkeleton } from '@/components/brand/Skeleton';

/**
 * Loading states.
 *
 * variant:
 *   "screen" — the school crest with a progress bar, filling the viewport
 *              (opening the app / sign-in)
 *   "page"   — an outline of the page (header, cards, panels) inside a portal,
 *              so the page appears to open immediately
 *   "inline" — a few placeholder rows, for a card or section
 *
 * If loading drags on (slow connection), a reassuring note appears.
 */
export default function BrandLoader({ variant = 'page', label = 'Loading', slowAfterMs = 6000 }) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), slowAfterMs);
    return () => clearTimeout(timer);
  }, [slowAfterMs]);

  const slowNote = slow && (
    <p className="mt-4 text-center text-xs text-ink-faint animate-fade-in-up">
      This is taking longer than usual — your connection may be slow. Please hold on.
    </p>
  );

  if (variant === 'page') {
    return (
      <div role="status" aria-live="polite">
        <span className="sr-only">{label}…</span>
        <PageSkeleton />
        {slowNote}
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div role="status" aria-live="polite" className="py-4">
        <span className="sr-only">{label}…</span>
        <ListSkeleton rows={3} />
        {slowNote}
      </div>
    );
  }

  const crestSize = 88;
  return (
    <div role="status" aria-live="polite" className="flex min-h-screen flex-col items-center justify-center bg-surface-muted px-6 text-center">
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
      <p className="mt-5 font-display text-base font-semibold text-night">Starehe Booking Management System</p>
      <div className="mt-4 h-1 w-40 overflow-hidden rounded-full bg-butter-200" aria-hidden="true">
        <div className="loader-bar h-full w-1/3 rounded-full bg-ember" />
      </div>
      <p className="mt-3 text-xs font-medium text-ink-muted">{label}…</p>
      {slowNote}
    </div>
  );
}
