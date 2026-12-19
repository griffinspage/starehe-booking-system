import clsx from 'clsx';

/** A soft pulsing placeholder block. */
export function Bone({ className }) {
  return <span className={clsx('block animate-pulse rounded-md bg-butter-200/70', className)} aria-hidden="true" />;
}

/**
 * Outline of a portal page — header, a row of number cards and two panels —
 * shown the instant a page is opened while its data arrives.
 */
export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-hidden="true">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2.5">
          <Bone className="h-3 w-24" />
          <Bone className="h-8 w-56" />
          <Bone className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="flex gap-2">
          <Bone className="h-10 w-28 rounded-lg" />
          <Bone className="h-10 w-36 rounded-lg" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex min-h-[132px] flex-col justify-between rounded-card border border-border bg-white p-5">
            <Bone className="h-3 w-24" />
            <div className="space-y-2">
              <Bone className="h-8 w-14" />
              <Bone className="h-2.5 w-20" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-card border border-border bg-white p-5 lg:col-span-2">
          <Bone className="h-4 w-40" />
          <ListSkeleton rows={4} className="mt-5" />
        </div>
        <div className="rounded-card border border-border bg-white p-5">
          <Bone className="h-4 w-28" />
          <ListSkeleton rows={3} className="mt-5" />
        </div>
      </div>
    </div>
  );
}

/** A few placeholder list rows, for a section that is still loading. */
export function ListSkeleton({ rows = 3, className }) {
  return (
    <div className={clsx('space-y-4', className)} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="flex-1 space-y-2">
            <Bone className={clsx('h-3.5', i % 2 ? 'w-3/4' : 'w-5/6')} />
            <Bone className={clsx('h-2.5', i % 2 ? 'w-1/2' : 'w-2/3')} />
          </div>
          <Bone className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </div>
  );
}
