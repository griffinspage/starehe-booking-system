// lib/auth.js
// Server-only helper: returns the logged-in user and their role from
// public.users, or an error response shape if not allowed.

import { createClient } from '@/lib/supabase/server';

/**
 * @param {string[]} allowedRoles roles permitted to continue
 * @returns {Promise<{ user, role } | { error: string, status: number }>}
 */
export async function requireRole(allowedRoles) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: 'Not authenticated', status: 401 };

  const { data: profile } = await supabase
    .from('users')
    .select('role')
    .eq('id', user.id)
    .single();

  const role = profile?.role;
  if (!allowedRoles.includes(role)) {
    return { error: 'You are not allowed to do this.', status: 403 };
  }

  return { user, role };
}
