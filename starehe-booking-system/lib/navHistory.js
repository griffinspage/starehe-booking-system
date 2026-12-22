// lib/navHistory.js
// Remembers how many in-app pages this tab has visited since it loaded, so a
// Back button knows whether the browser's "back" stays inside the system.
// It lives in memory on purpose: a new tab, or a reload, starts at zero and
// the Back button falls back to a fixed parent page instead of leaving the app.
//
// Browser back/forward both fire 'popstate' and can't be told apart, so every
// popstate is counted as "back". That can only make the count too low, which
// is safe: the button then goes to its parent page rather than out of the app.

let depth = 0;
let lastPath = null;
let popping = false;
let listening = false;

export function startNavTracking() {
  if (listening || typeof window === 'undefined') return;
  listening = true;
  window.addEventListener('popstate', () => {
    popping = true;
  });
}

export function recordPath(path) {
  if (lastPath === null) {
    lastPath = path;
    return;
  }
  if (path === lastPath) return;
  depth = popping ? Math.max(0, depth - 1) : depth + 1;
  popping = false;
  lastPath = path;
}

export function canGoBackInApp() {
  return depth > 0;
}
