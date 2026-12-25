import clsx from 'clsx';
import { ROLE_SHORT, ROLE_LABELS, prerequisitesFor, waitingOn } from '@/utils/approvalStages';

const STATE_TEXT = { done: 'signed', rejected: 'did not approve', current: 'can sign now', todo: 'not yet' };

/**
 * Approval progress strip: SM1 SM2 SM3 SM4 → W (and P, the Principal, when
 * the patron asked for the Principal's approval — on the same level as W),
 * then D (the Director, when asked for), who signs after everyone else.
 * A connector is drawn only where one stage really waits for another (in
 * parallel mode just "Senior Masters → Welfare"; in sequential mode between
 * every stage). Stages that can sign right now are highlighted.
 *
 * chain:   [{ role, decision }] in APPROVAL_CHAIN order
 * current: the viewer's own role (outlined when it is their turn)
 */
export default function StageProgress({ chain, current, compact = false }) {
  const open = new Set(waitingOn(chain));
  return (
    <ol className="flex items-center gap-1" aria-label="Approval progress">
      {chain.map((step, i) => {
        const state =
          step.decision === 'approved'
            ? 'done'
            : step.decision === 'rejected'
              ? 'rejected'
              : open.has(step.role)
                ? 'current'
                : 'todo';
        const next = chain[i + 1];
        const linked = next && prerequisitesFor(next.role).includes(step.role);
        const isMe = step.role === current;
        return (
          <li key={step.role} className="flex items-center gap-1" title={`${ROLE_LABELS[step.role]}: ${STATE_TEXT[state]}`}>
            <span
              className={clsx(
                'flex items-center justify-center rounded-full font-bold',
                compact ? 'h-5 min-w-5 px-1 text-[9px]' : 'h-6 min-w-6 px-1.5 text-[10px]',
                state === 'done' && 'bg-brand text-white',
                state === 'rejected' && 'bg-ember text-white',
                state === 'current' && 'bg-clay text-white',
                state === 'current' && isMe && 'ring-2 ring-gold-200',
                state === 'todo' && 'bg-surface-muted text-ink-faint ring-1 ring-border'
              )}
            >
              {state === 'done' ? '✓ ' : ''}
              {ROLE_SHORT[step.role].replace('Welfare', 'W').replace('Principal', 'P').replace('Director', 'D')}
            </span>
            {next && linked && (
              <span className={clsx('h-0.5 w-3', state === 'done' ? 'bg-brand' : 'bg-border')} />
            )}
            {next && !linked && <span className="w-0.5" />}
          </li>
        );
      })}
    </ol>
  );
}
