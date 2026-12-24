'use client';

import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { LuBadgeCheck, LuPenLine, LuSparkles } from 'react-icons/lu';
import SignaturePad from '@/components/signature/SignaturePad';

/**
 * Lets the approver sign with their saved signature (one click) or by hand.
 *
 * Ref API:
 *   getSignature() → Promise<{ source: 'saved' } | { source: 'drawn', blob } | null>
 *   (null = nothing to sign with yet)
 */
const SignatureChooser = forwardRef(function SignatureChooser({ saved, signatureHref }, ref) {
  const padRef = useRef(null);
  const hasSaved = Boolean(saved?.hasSignature && saved?.url);
  // null = not chosen yet → default to the saved signature once it's known
  // (it may finish loading after this panel opens).
  const [choice, setChoice] = useState(null);
  const mode = choice ?? (hasSaved ? 'saved' : 'drawn');
  const effectiveMode = hasSaved ? mode : 'drawn';
  const setMode = setChoice;

  useImperativeHandle(ref, () => ({
    async getSignature() {
      if (effectiveMode === 'saved') return { source: 'saved' };
      if (padRef.current?.isEmpty() ?? true) return null;
      const blob = await padRef.current.getBlob();
      return blob ? { source: 'drawn', blob } : null;
    },
  }));

  return (
    <div className="space-y-3">
      {hasSaved && (
        <div role="radiogroup" aria-label="How to sign" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {[
            ['saved', LuBadgeCheck, 'Use my saved signature', 'One click — applied exactly as saved'],
            ['drawn', LuPenLine, 'Sign by hand', 'Draw with mouse, stylus or finger'],
          ].map(([value, Icon, title, sub]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              onClick={() => setMode(value)}
              className={clsx(
                'flex items-start gap-3 rounded-lg border p-3 text-left transition-colors',
                mode === value ? 'border-navy-500 bg-navy-50 ring-2 ring-navy-100' : 'border-border bg-white hover:bg-surface-muted'
              )}
            >
              <Icon className={clsx('mt-0.5 h-4 w-4 shrink-0', mode === value ? 'text-navy-600' : 'text-ink-faint')} />
              <span>
                <span className="block text-sm font-semibold text-ink">{title}</span>
                <span className="block text-xs text-ink-muted">{sub}</span>
              </span>
            </button>
          ))}
        </div>
      )}

      {effectiveMode === 'saved' ? (
        <div className="flex items-center justify-center rounded-lg border border-border bg-white px-4 py-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={saved.url} alt="Your saved signature" className="max-h-24 w-auto object-contain" />
        </div>
      ) : (
        <>
          {/* Once drawing starts, stay on "Sign by hand" even if the saved
              signature finishes loading afterwards. */}
          <SignaturePad ref={padRef} onBegin={() => setChoice((c) => c ?? 'drawn')} />
          {!hasSaved && signatureHref && (
            <p className="flex items-center gap-1.5 text-xs text-ink-muted">
              <LuSparkles className="h-3.5 w-3.5 text-gold-600" />
              Sign faster next time —{' '}
              <Link href={signatureHref} className="font-semibold text-navy-600 hover:underline">
                save your signature
              </Link>
            </p>
          )}
        </>
      )}
    </div>
  );
});

export default SignatureChooser;
