'use client';

import { forwardRef, useState } from 'react';
import { LuLock, LuEye, LuEyeOff } from 'react-icons/lu';

/**
 * Password field with a lock icon and a show/hide (eye) toggle.
 * Works with react-hook-form's register() or as a controlled input.
 */
const PasswordInput = forwardRef(function PasswordInput({ label, error, hint, id, className, ...props }, ref) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      {label && (
        <label htmlFor={id} className="label">
          {label}
        </label>
      )}
      <div className="relative">
        <LuLock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" aria-hidden="true" />
        <input
          id={id}
          ref={ref}
          type={visible ? 'text' : 'password'}
          spellCheck={false}
          autoCapitalize="none"
          aria-invalid={error ? true : undefined}
          className={`input-field pl-10 pr-11 ${className || ''}`}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          aria-controls={id}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-ink-faint transition-colors hover:bg-surface-muted hover:text-ink"
        >
          {visible ? <LuEyeOff className="h-4 w-4" /> : <LuEye className="h-4 w-4" />}
        </button>
      </div>
      {hint && !error && <p className="mt-1 text-xs text-ink-faint">{hint}</p>}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
});

export default PasswordInput;
