'use client';

// One-click stamp while signing. Press "Stamp" to add your saved office stamp
// to this document (press again to take it off). The stamp is placed over the
// signature on the PDF.
//
//   stamp:     { hasStamp, url } from /api/approvals/stamp (undefined while loading)
//   stamped:   whether this document will be stamped
//   onChange:  (next: boolean) => void
//   stampHref: where to save a stamp if there is none

import Link from 'next/link';
import clsx from 'clsx';
import { LuStamp, LuCheck } from 'react-icons/lu';

export default function StampButton({ stamp, stamped, onChange, stampHref, label = 'Stamp' }) {
  if (!stamp || stamp.setupNeeded) return null;

  if (!stamp.hasStamp) {
    return stampHref ? (
      <p className="flex items-center gap-1.5 text-xs text-ink-muted">
        <LuStamp className="h-3.5 w-3.5 text-ink-faint" /> Have an office stamp?{' '}
        <Link href={stampHref} className="font-semibold text-navy-600 hover:underline">
          Save it to stamp in one click
        </Link>
      </p>
    ) : null;
  }

  return (
    <button
      type="button"
      aria-pressed={stamped}
      onClick={() => onChange(!stamped)}
      title={stamped ? 'Click to remove the stamp' : 'Add your saved stamp to this document'}
      className={clsx(
        'group inline-flex items-center gap-2.5 rounded-full border py-1 pl-1 pr-3.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-navy-500/40',
        stamped
          ? 'border-navy-600 bg-navy-600 text-white hover:bg-navy-700'
          : 'border-border bg-white text-ink-muted hover:border-navy-200 hover:bg-navy-50 hover:text-navy-700'
      )}
    >
      <span
        className={clsx(
          'flex h-8 w-8 items-center justify-center overflow-hidden rounded-full',
          stamped ? 'bg-white' : 'bg-surface-muted'
        )}
      >
        {stamped && stamp.url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={stamp.url} alt="" className="h-7 w-7 object-contain" />
        ) : (
          <LuStamp className="h-4 w-4" />
        )}
      </span>
      {stamped ? (
        <>
          <LuCheck className="h-4 w-4" /> Stamped
        </>
      ) : (
        label
      )}
    </button>
  );
}
