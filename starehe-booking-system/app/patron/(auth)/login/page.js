'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import notify from '@/lib/notify';
import Input from '@/components/ui/Input';
import PasswordInput from '@/components/ui/PasswordInput';
import RememberMe, { readRememberPref, saveRememberPref } from '@/components/auth/RememberMe';
import { applyRememberMe } from '@/lib/rememberMe';
import Button from '@/components/ui/Button';
import AuthShell from '@/components/auth/AuthShell';
import BrandLoader from '@/components/brand/BrandLoader';
import { createClient } from '@/lib/supabase/client';
import { clearClientCache } from '@/lib/clientCache';
import { patronLoginSchema } from '@/utils/validation';

// Everyone with an account signs in here; where they land depends on their role.
const ROLE_REDIRECTS = {
  club_patron: '/patron/dashboard',
  sm1: '/approvals/sm1',
  sm2: '/approvals/sm2',
  sm3: '/approvals/sm3',
  sm4: '/approvals/sm4',
  welfare_head: '/approvals/welfare',
  principal: '/approvals/principal',
  director: '/director',
  kitchen: '/kitchen',
  admin: '/admin',
};

/** Only follow same-site paths (never "//evil.com" or "https://…"). */
function safeRedirect(path) {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') || path.startsWith('/\\')) return null;
  if (path.startsWith('/patron/login') || path.startsWith('/patron/signup')) return null;
  return path;
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const [ready, setReady] = useState(false);
  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm({ resolver: zodResolver(patronLoginSchema), defaultValues: { remember: true } });

  // Sign out any existing session on this browser so the form always starts
  // fresh ('local' leaves the user's other devices signed in).
  useEffect(() => {
    setValue('remember', readRememberPref());
    clearClientCache();
    const supabase = createClient();
    supabase.auth.signOut({ scope: 'local' }).finally(() => setReady(true));
  }, [setValue]);

  async function onSubmit({ email, password, remember }) {
    setSubmitting(true);
    const supabase = createClient();

    const { data: authData, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      error.message === 'Invalid login credentials'
        ? notify.error('Incorrect email or password', 'Check both and try again, or reset your password.')
        : notify.error("Couldn't sign you in", error.message);
      setSubmitting(false);
      return;
    }

    applyRememberMe(remember);
    saveRememberPref(remember);

    const { data: profile } = await supabase.from('users').select('role').eq('id', authData.user.id).single();

    notify.success('Signed in', 'Taking you to your dashboard…', { duration: 2500 });

    const destination =
      safeRedirect(searchParams.get('redirectedFrom')) || ROLE_REDIRECTS[profile?.role] || '/patron/dashboard';

    router.push(destination);
    router.refresh();
  }

  return (
    <AuthShell mode="signin" title="Welcome back" subtitle="Sign in with your school account. You'll be taken to your own dashboard.">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Input
          id="email"
          type="email"
          label="Email address"
          placeholder="name@starehe.ac.ke"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />

        <div>
          <PasswordInput
            id="password"
            label="Password"
            placeholder="Password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <RememberMe {...register('remember')} />
            <Link href="/patron/forgot-password" className="text-xs font-semibold text-brand hover:underline">
              Forgot password?
            </Link>
          </div>
        </div>

        <Button type="submit" className="w-full py-3" loading={submitting} disabled={!ready || submitting}>
          Sign in
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-ink-muted">
        New club patron?{' '}
        <Link href="/patron/signup" className="font-semibold text-brand hover:underline">
          Create an account
        </Link>
      </p>
    </AuthShell>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<BrandLoader variant="screen" />}>
      <LoginForm />
    </Suspense>
  );
}
