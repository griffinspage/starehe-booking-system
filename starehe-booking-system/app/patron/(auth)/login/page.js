'use client';

import { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import toast from 'react-hot-toast';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import AuthShell from '@/components/auth/AuthShell';
import BrandLoader from '@/components/brand/BrandLoader';
import { createClient } from '@/lib/supabase/client';
import { patronLoginSchema } from '@/utils/validation';

// Everyone with an account signs in here; where they land depends on their role.
const ROLE_REDIRECTS = {
  club_patron: '/patron/dashboard',
  sm1: '/approvals/sm1',
  sm2: '/approvals/sm2',
  sm3: '/approvals/sm3',
  sm4: '/approvals/sm4',
  welfare_head: '/approvals/welfare',
  director: '/director',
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
    formState: { errors },
  } = useForm({ resolver: zodResolver(patronLoginSchema) });

  // Sign out any existing session so the form always starts fresh
  useEffect(() => {
    const supabase = createClient();
    supabase.auth.signOut().finally(() => setReady(true));
  }, []);

  async function onSubmit({ email, password }) {
    setSubmitting(true);
    const supabase = createClient();

    const { data: authData, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      toast.error(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message);
      setSubmitting(false);
      return;
    }

    const { data: profile } = await supabase.from('users').select('role').eq('id', authData.user.id).single();

    toast.success('Welcome back!');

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
          <Input
            id="password"
            type="password"
            label="Password"
            placeholder="••••••••"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />
          <div className="mt-2 flex justify-end">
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
