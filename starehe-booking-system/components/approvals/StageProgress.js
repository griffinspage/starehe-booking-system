import clsx from 'clsx';
import { ROLE_SHORT, ROLE_LABELS } from '@/utils/approvalStages';

/**
 * Five-step SM1 → SM4 → Welfare progress strip.
 * chain: [{ role, decision }] in order. `current` highlights the viewer's stage.
 */
export default function StageProgress({ chain, current, compact = false }) {
  return (
    <ol className="flex items-center gap-1" aria-label="Approval progress">
      {chain.map((step, i) => {
        const isCurrent = step.role === current && step.decision === 'pending';
        const state =
          step.decision === 'approved' ? 'done' : step.decision === 'rejected' ? 'rejected' : isCurrent ? 'current' : 'todo';
        return (
          <li key={step.role} className="flex items-center gap-1" title={`${ROLE_LABELS[step.role]}: ${step.decision}`}>
            <span
              className={clsx(
                'flex items-center justify-center rounded-full font-bold',
                compact ? 'h-5 min-w-5 px-1 text-[9px]' : 'h-6 min-w-6 px-1.5 text-[10px]',
                state === 'done' && 'bg-emerald-600 text-white',
                state === 'rejected' && 'bg-red-600 text-white',
                state === 'current' && 'bg-gold-500 text-white ring-2 ring-gold-200',
                state === 'todo' && 'bg-surface-muted text-ink-faint ring-1 ring-border'
              )}
            >
              {ROLE_SHORT[step.role].replace('Welfare', 'W')}
            </span>
            {i < chain.length - 1 && (
              <span className={clsx('h-0.5 w-3', state === 'done' ? 'bg-emerald-500' : 'bg-border')} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
