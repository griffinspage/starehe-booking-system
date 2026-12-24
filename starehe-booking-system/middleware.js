// middleware.js
// Route protection with strict role enforcement:
//  - /patron/**      requires a logged-in Club Patron (club_patron role) — non-patron roles are redirected to their own dashboard
//  - /approvals/**   requires the specific approver role matching the route segment (sm1→/approvals/sm1, etc.)
//  - /admin/**       requires the admin role
//  - /director/**    requires the director role
//  - /kitchen/**     requires the kitchen role (Kitchen Department)
// Also refreshes the Supabase auth cookie on every request so sessions don't silently expire.

import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { REMEMBER_COOKIE, ALIVE_COOKIE } from '@/lib/rememberMe';
import { ROLE_COOKIE, ROLE_TTL_MS, readRoleCookie, makeRoleCookie } from '@/lib/roleCookie';

/** Returns the canonical landing dashboard for a given role. */
function getDashboard(role) {
  switch (role) {
    case 'club_patron':  return '/patron/dashboard';
    case 'admin':        return '/admin';
    case 'sm1':          return '/approvals/sm1';
    case 'sm2':          return '/approvals/sm2';
    case 'sm3':          return '/approvals/sm3';
    case 'sm4':          return '/approvals/sm4';
    case 'welfare_head': return '/approvals/welfare';
    case 'principal':    return '/approvals/principal';
    case 'director':     return '/director';
    case 'kitchen':      return '/kitchen';
    default:             return '/';
  }
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Blocks requests that change data when they come from another website
 * (cross-site request forgery): a browser always says where a request came
 * from, and it must be this site.
 */
function isCrossSiteWrite(request) {
  if (!UNSAFE_METHODS.has(request.method)) return false;
  if (request.headers.get('sec-fetch-site') === 'cross-site') return true;
  const origin = request.headers.get('origin');
  if (!origin) return false; // not sent by a browser page
  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    return true;
  }
  const hosts = [request.headers.get('x-forwarded-host'), request.headers.get('host'), request.nextUrl.host];
  return !hosts.filter(Boolean).includes(originHost);
}

export async function middleware(request) {
  if (request.nextUrl.pathname.startsWith('/api/') && isCrossSiteWrite(request)) {
    return NextResponse.json({ error: 'This request was blocked for your security.' }, { status: 403 });
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        get(name) {
          return request.cookies.get(name)?.value;
        },
        set(name, value, options) {
          request.cookies.set({ name, value, ...options });
          response = NextResponse.next({ request });
          response.cookies.set({ name, value, ...options });
        },
        remove(name, options) {
          request.cookies.set({ name, value: '', ...options });
          response = NextResponse.next({ request });
          response.cookies.set({ name, value: '', ...options });
        },
      },
    }
  );

  // Refresh the session (keeps auth cookies alive) and verify it.
  // getClaims() checks the token's signature locally instead of calling
  // Supabase Auth over the network on every request (see lib/supabase/fastAuth.js).
  const { data: claimsData } = await supabase.auth.getClaims();
  const user = claimsData?.claims?.sub
    ? { id: claimsData.claims.sub, session: claimsData.claims.session_id || '' }
    : null;

  const pathname = request.nextUrl.pathname;

  // ── Public routes ─────────────────────────────────────────────────────────
  const isPublic =
    pathname === '/' ||
    pathname.startsWith('/patron/login') ||
    pathname.startsWith('/patron/signup') ||
    pathname.startsWith('/patron/forgot-password') ||
    pathname.startsWith('/patron/reset-password') ||
    // Teacher bookings need no account (page + its API route)
    pathname.startsWith('/teacher-booking') ||
    pathname === '/api/bookings/teacher';

  // ── "Remember me" not ticked + browser was closed → end the session ──────
  // (lib/rememberMe.js sets these cookies at sign-in)
  if (user && request.cookies.get(REMEMBER_COOKIE)?.value === '0' && !request.cookies.get(ALIVE_COOKIE)) {
    await supabase.auth.signOut({ scope: 'local' }); // this browser only
    const cleared = response.cookies.getAll();
    let out = response;
    if (!isPublic) {
      const url = request.nextUrl.clone();
      url.pathname = '/patron/login';
      url.search = '';
      out = NextResponse.redirect(url);
      cleared.forEach((c) => out.cookies.set(c));
    }
    out.cookies.set(REMEMBER_COOKIE, '', { path: '/', maxAge: 0 });
    return out;
  }

  if (isPublic) {
    return response;
  }

  // ── Not authenticated ──────────────────────────────────────────────────────
  if (!user) {
    const url = request.nextUrl.clone();
    url.pathname = '/patron/login';
    url.searchParams.set('redirectedFrom', pathname);
    return NextResponse.redirect(url);
  }

  // API routes check the caller's role themselves (live, from the database),
  // so middleware only needs to know the user is signed in.
  if (pathname.startsWith('/api/')) {
    return response;
  }

  // ── Role for page routing: signed 5-minute cookie, else the database ──────
  // Bound to this login session: signing in again always re-reads the role.
  const roleOwner = `${user.id}:${user.session}`;
  let role = await readRoleCookie(request.cookies.get(ROLE_COOKIE)?.value, roleOwner);
  if (!role) {
    const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single();
    role = profile?.role;
    const value = await makeRoleCookie(roleOwner, role);
    if (value) {
      response.cookies.set(ROLE_COOKIE, value, {
        path: '/',
        httpOnly: true,
        sameSite: 'lax',
        secure: request.nextUrl.protocol === 'https:',
        maxAge: Math.floor(ROLE_TTL_MS / 1000),
      });
    }
  }

  // ── Admin pages ───────────────────────────────────────────────────────────
  if (pathname.startsWith('/admin') && role !== 'admin') {
    return NextResponse.redirect(new URL(getDashboard(role), request.url));
  }

  // ── Director pages ────────────────────────────────────────────────────────
  if (pathname.startsWith('/director') && role !== 'director') {
    return NextResponse.redirect(new URL(getDashboard(role), request.url));
  }

  // ── Kitchen pages ─────────────────────────────────────────────────────────
  if (pathname.startsWith('/kitchen') && role !== 'kitchen') {
    return NextResponse.redirect(new URL(getDashboard(role), request.url));
  }

  // ── Patron pages (strict: only club_patron may enter /patron/*) ───────────
  if (
    pathname.startsWith('/patron') &&
    !isPublic &&
    role !== 'club_patron'
  ) {
    // Approvers and admins visiting /patron/* get sent to their own dashboard
    return NextResponse.redirect(new URL(getDashboard(role), request.url));
  }

  // ── Approval pages (each approver may only visit their own segment) ────────
  if (pathname.startsWith('/approvals')) {
    const allowed = {
      sm1:          '/approvals/sm1',
      sm2:          '/approvals/sm2',
      sm3:          '/approvals/sm3',
      sm4:          '/approvals/sm4',
      welfare_head: '/approvals/welfare',
      principal:    '/approvals/principal',
    };

    // /approvals/review/* is accessible by any approver role or admin (read-only)
    if (pathname.startsWith('/approvals/review')) {
      const approverRoles = ['sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'principal', 'director', 'admin'];
      if (!approverRoles.includes(role)) {
        return NextResponse.redirect(new URL(getDashboard(role), request.url));
      }
      return response;
    }

    // For all other /approvals/* paths, enforce the role→path mapping
    // (roles with no approver segment — patrons, admins — are sent home;
    // previously `?? ''` let them through because every path starts with '')
    if (!allowed[role] || !pathname.startsWith(allowed[role])) {
      return NextResponse.redirect(new URL(getDashboard(role), request.url));
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Run on all routes except Next.js internals and static files.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};