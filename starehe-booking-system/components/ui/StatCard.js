import Link from 'next/link';
import clsx from 'clsx';
import { LuArrowUpRight } from 'react-icons/lu';

const DOTS = {
  default: null,
  pending: 'bg-clay',
  approved: 'bg-brand',
  rejected: 'bg-ember',
};

/**
 * A single number with a label. Calm by design: white card, one small
 * status dot, and an optional `featured` variant (solid brand blue) for the
 * number that matters most on a page.
 *
 * Props: label, value, hint, icon, tone ('default'|'pending'|'approved'|'rejected'),
 *        featured, href (makes the whole card a link)
 */
export default function StatCard({ label, value, hint, icon: Icon, tone = 'default', featured = false, href }) {
  const dot = DOTS[tone];

  const body = (
    <div
      className={clsx(
        'group flex h-full min-h-[132px] flex-col justify-between rounded-card border p-5 transition-colors duration-200',
        featured ? 'border-brand bg-brand text-white' : 'border-border bg-white text-ink',
        href && !featured && 'hover:border-ink/20',
        href && featured && 'hover:bg-brand-dark'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <p className={clsx('flex items-center gap-2 text-[13px] font-medium', featured ? 'text-white/80' : 'text-ink-muted')}>
          {dot && !featured && <span className={clsx('h-1.5 w-1.5 rounded-full', dot)} />}
          {label}
        </p>
        {href ? (
          <span
            className={clsx(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5',
              featured ? 'border-white/30 text-white' : 'border-border text-ink-muted'
            )}
          >
            <LuArrowUpRight className="h-3.5 w-3.5" />
          </span>
        ) : (
          Icon && <Icon className={clsx('h-4 w-4 shrink-0', featured ? 'text-white/70' : 'text-ink-faint')} />
        )}
      </div>
      <div>
        <p className="mt-4 font-display text-[34px] font-semibold leading-none tracking-tight">{value}</p>
        {hint && <p className={clsx('mt-2 text-xs', featured ? 'text-white/70' : 'text-ink-faint')}>{hint}</p>}
      </div>
    </div>
  );

  if (!href) return body;
  return (
    <Link href={href} className="block h-full rounded-card focus-visible:outline-offset-4">
      {body}
    </Link>
  );
}
