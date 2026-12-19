'use client';

import { forwardRef } from 'react';

/** Compact "Remember me" checkbox for the auth forms. */
const RememberMe = forwardRef(function RememberMe({ id = 'remember', hint, ...props }, ref) {
  return (
    <div>
      <label htmlFor={id} className="inline-flex cursor-pointer select-none items-center gap-2.5 text-sm text-ink">
        <input
          id={id}
          ref={ref}
          type="checkbox"
          className="h-4 w-4 cursor-pointer rounded border-border accent-brand focus-visible:outline-brand"
          {...props}
        />
        Remember me
      </label>
      {hint && <p className="ml-[26px] mt-0.5 text-[11px] text-ink-faint">{hint}</p>}
    </div>
  );
});

export default RememberMe;

export const REMEMBER_PREF_KEY = 'sbms_remember_pref';

/** The user's last choice on this device (defaults to remembered). */
export function readRememberPref() {
  try {
    return localStorage.getItem(REMEMBER_PREF_KEY) !== '0';
  } catch {
    return true;
  }
}

export function saveRememberPref(remember) {
  try {
    localStorage.setItem(REMEMBER_PREF_KEY, remember ? '1' : '0');
  } catch {
    /* private mode — ignore */
  }
}
