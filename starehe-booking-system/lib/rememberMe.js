// lib/rememberMe.js
// "Remember me". Supabase keeps a session for weeks by default. When the user
// does NOT tick "Remember me" we set two cookies:
//   sbms_remember=0  (lasts a year)          — this browser chose a short session
//   sbms_alive=1     (no expiry → browser session cookie, cleared when the
//                     browser is closed, shared by all tabs)
// middleware.js signs the user out when sbms_remember=0 but sbms_alive is gone,
// i.e. the browser was closed and reopened.

export const REMEMBER_COOKIE = 'sbms_remember';
export const ALIVE_COOKIE = 'sbms_alive';

/** Call in the browser right after a successful sign-in. */
export function applyRememberMe(remember) {
  const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
  if (remember) {
    document.cookie = `${REMEMBER_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
    document.cookie = `${ALIVE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  } else {
    document.cookie = `${REMEMBER_COOKIE}=0; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    document.cookie = `${ALIVE_COOKIE}=1; Path=/; SameSite=Lax${secure}`;
  }
}
