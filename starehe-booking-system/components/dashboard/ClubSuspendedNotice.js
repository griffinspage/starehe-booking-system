import { LuBan } from 'react-icons/lu';
import { formatDateTime } from '@/utils/time';

/**
 * Shown to a patron whose club the Director has suspended: the Director's own
 * note, when it happened, and what is (and isn't) still possible.
 */
export default function ClubSuspendedNotice({ suspension, title = 'Your club has been suspended by the Director' }) {
  if (!suspension) return null;
  return (
    <section className="rounded-card border border-ember-200 bg-white" role="alert">
      <div className="flex items-start gap-4 p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ember-50 text-ember">
          <LuBan className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-[15px] font-semibold text-night">{title}</p>
          <p className="mt-0.5 text-xs text-ink-faint">Since {formatDateTime(suspension.suspendedAt)}</p>
          <blockquote className="mt-3 whitespace-pre-line border-l-2 border-ember pl-3 text-sm leading-relaxed text-ink">
            {suspension.note}
          </blockquote>
          <p className="mt-3 text-xs text-ink-muted">
            You can still sign in and view your bookings, but you can&apos;t book resources or submit requisitions until
            the Director reinstates the club.
          </p>
        </div>
      </div>
    </section>
  );
}
