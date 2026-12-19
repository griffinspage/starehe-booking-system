'use client';

// lib/confirm.js
// A styled replacement for window.confirm():
//   if (!(await confirmAction({ title: 'Remove account?', message: '…', confirmLabel: 'Remove', tone: 'danger' }))) return;
// Rendered by components/ui/ConfirmHost.js (mounted once in the root layout).

let listener = null;

export function setConfirmListener(fn) {
  listener = fn;
}

export function confirmAction(options) {
  if (!listener) return Promise.resolve(window.confirm(options?.message || options?.title || 'Are you sure?'));
  return new Promise((resolve) => listener({ ...options, resolve }));
}
