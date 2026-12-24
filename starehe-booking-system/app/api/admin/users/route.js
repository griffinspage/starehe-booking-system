export const dynamic = 'force-dynamic';

// app/api/admin/users/route.js
// GET  — list every user with their role (admin only)
// POST — create a brand-new user (e.g. a Senior Master or the Welfare Head)
//        directly via Supabase Auth admin API, with the role already set —
//        this is what removes the need to touch the Supabase table editor.

import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { passwordProblem } from '@/utils/passwordPolicy';

const VALID_ROLES = ['club_patron', 'sm1', 'sm2', 'sm3', 'sm4', 'welfare_head', 'principal', 'director', 'kitchen', 'admin'];

async function requireAdmin(supabase) {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not authenticated', status: 401 };

  const { data: profile } = await supabase.from('users').select('role').eq('id', user.id).single();
  if (profile?.role !== 'admin') return { error: 'Admin access required.', status: 403 };

  return { user };
}

export async function GET() {
  const supabase = await createClient();
  const check = await requireAdmin(supabase);
  if (check.error) return NextResponse.json({ error: check.error }, { status: check.status });

  const admin = createAdminClient();
  const { data, error } = await admin.from('users').select('*').order('created_at', { ascending: false });
  if (error) {
    console.error('admin/users:', error);
    return NextResponse.json({ error: 'Could not load the users.' }, { status: 500 });
  }

  return NextResponse.json({ users: data || [] });
}

export async function POST(request) {
  const supabase = await createClient();
  const check = await requireAdmin(supabase);
  if (check.error) return NextResponse.json({ error: check.error }, { status: check.status });

  const body = await request.json();
  const { email, password, fullName, role } = body;

  if (!email || !password || !role) {
    return NextResponse.json({ error: 'email, password, and role are required.' }, { status: 400 });
  }
  if (!VALID_ROLES.includes(role)) {
    return NextResponse.json({ error: 'Invalid role.' }, { status: 400 });
  }
  const weak = passwordProblem(password, { email, name: fullName });
  if (weak) {
    return NextResponse.json({ error: weak }, { status: 400 });
  }

  const admin = createAdminClient();

  // 1. Create the actual auth account (pre-confirmed, so they can log in right away
  //    without waiting on a confirmation email — appropriate for staff accounts an
  //    admin is setting up on someone else's behalf).
  const { data: authData, error: authError } =
  await admin.auth.admin.createUser({
  email,
  password,
  email_confirm: true,
  user_metadata: {
    full_name: fullName,
    role: role,
  },
});

  if (authError) {
    console.error('Create user failed:', authError);
    const exists = /already|registered|exists/i.test(authError.message || '');
    return NextResponse.json(
      { error: exists ? 'An account with this email already exists.' : 'The account could not be created. Check the details and try again.' },
      { status: 400 }
    );
  }

  const newUserId = authData.user.id;

  // 2. Create the profile row with the role already set
  const { data: profile, error: profileError } = await admin
  .from('users')
  .update({
    full_name: fullName || email,
    role,
  })
  .eq('id', newUserId)
  .select()
  .single();
if (profileError) {
  console.error('Create user profile failed:', profileError);

  // Roll back the auth user so we don't leave an orphaned account
  await admin.auth.admin.deleteUser(newUserId);

  return NextResponse.json(
    { error: 'The account could not be created. Please try again.' },
    { status: 500 }
  );
}

  return NextResponse.json({ user: profile }, { status: 201 });
}