'use client';

import clsx from 'clsx';
import { LuCheck, LuX } from 'react-icons/lu';
import { checkPassword, passwordScore } from '@/utils/passwordPolicy';

const LEVELS = [
  { label: '', bar: 'bg-border', text: 'text-ink-faint' },
  { label: 'Weak', bar: 'bg-ember', text: 'text-ember' },
  { label: 'Fair', bar: 'bg-clay', text: 'text-clay' },
  { label: 'Strong', bar: 'bg-brand', text: 'text-brand' },
  { label: 'Very strong', bar: 'bg-brand', text: 'text-brand' },
];

/** Live strength meter + rule checklist under a new-password field. */
export default function PasswordStrength({ password, context }) {
  const score = passwordScore(password, context);
  const rules = checkPassword(password, context);
  const level = LEVELS[score];
  const started = Boolean(password);

  return (
    <div className="mt-2.5" aria-live="polite">
      <div className="flex items-center gap-3">
        <div className="flex flex-1 gap-1" aria-hidden="true">
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className={clsx('h-1.5 flex-1 rounded-full transition-colors', i <= score ? level.bar : 'bg-border')} />
          ))}
        </div>
        <span className={clsx('w-20 text-right text-xs font-semibold', level.text)}>{started ? level.label : ''}</span>
      </div>
      <ul className="mt-2.5 space-y-1">
        {rules.map((r) => (
          <li key={r.id} className={clsx('flex items-start gap-2 text-xs', !started ? 'text-ink-faint' : r.ok ? 'text-ink-muted' : 'text-ink')}>
            {started && r.ok ? (
              <LuCheck className="mt-px h-3.5 w-3.5 shrink-0 text-brand" />
            ) : (
              <LuX className={clsx('mt-px h-3.5 w-3.5 shrink-0', started ? 'text-ember' : 'text-ink-faint/60')} />
            )}
            <span>{r.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
