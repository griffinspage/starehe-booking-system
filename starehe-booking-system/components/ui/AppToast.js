'use client';

import clsx from 'clsx';
import toast from 'react-hot-toast';
import { LuCircleCheck, LuCircleAlert, LuInfo, LuTriangleAlert, LuX } from 'react-icons/lu';

const TONES = {
  success: { icon: LuCircleCheck, chip: 'bg-brand-50 text-brand', bar: 'bg-brand' },
  info: { icon: LuInfo, chip: 'bg-surface-muted text-night', bar: 'bg-night' },
  warning: { icon: LuTriangleAlert, chip: 'bg-gold-50 text-clay', bar: 'bg-clay' },
  error: { icon: LuCircleAlert, chip: 'bg-ember-50 text-ember', bar: 'bg-ember' },
};

/** The in-app message card rendered by lib/notify.js. */
export default function AppToast({ t, tone = 'info', title, description }) {
  const { icon: Icon, chip, bar } = TONES[tone] || TONES.info;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      aria-live={tone === 'error' ? 'assertive' : 'polite'}
      className={clsx(
        'pointer-events-auto relative flex w-[360px] max-w-[calc(100vw-2rem)] items-start gap-3 overflow-hidden rounded-xl border border-border bg-white py-3.5 pl-4 pr-10 shadow-card-hover transition-all duration-200',
        t.visible ? 'translate-y-0 opacity-100' : '-translate-y-1 opacity-0'
      )}
    >
      <span className={clsx('absolute inset-y-0 left-0 w-[3px]', bar)} aria-hidden="true" />
      <span className={clsx('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg', chip)}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug text-night">{title}</p>
        {description && <p className="mt-0.5 text-[13px] leading-snug text-ink-muted">{description}</p>}
      </div>
      <button
        type="button"
        onClick={() => toast.dismiss(t.id)}
        aria-label="Dismiss"
        className="absolute right-2 top-2 rounded-md p-1.5 text-ink-faint transition-colors hover:bg-surface-muted hover:text-night"
      >
        <LuX className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
