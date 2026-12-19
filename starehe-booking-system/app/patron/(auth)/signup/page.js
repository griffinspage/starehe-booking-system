'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import notify from '@/lib/notify';
import { LuMailCheck } from 'react-icons/lu';
import Input from '@/components/ui/Input';
import PasswordInput from '@/components/ui/PasswordInput';
import PasswordStrength from '@/components/auth/PasswordStrength';
import RememberMe, { saveRememberPref } from '@/components/auth/RememberMe';
import { applyRememberMe } from '@/lib/rememberMe';
import Button from '@/components/ui/Button';
import AuthShell from '@/components/auth/AuthShell';
import { createClient } from '@/lib/supabase/client';
import { patronSignupSchema } from '@/utils/validation';

export default function SignupPage() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [sentTo, setSentTo] = useState(null);
  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({ resolver: zodResolver(patronSignupSchema), defaultValues: { remember: true } });

  const [password, email, clubName, patronName] = watch(['password', 'email', 'clubName', 'patronName']);

  async function onSubmit({ patronName, clubName, email, password, remember }) {
    saveRememberPref(remember);
    setSubmitting(true);
    const supabase = createClient();

    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        // full_name → users.full_name and club_patrons.patron_name (patron in charge)
        options: { data: { club_name: clubName.trim(), full_name: patronName.trim().replace(/s+/g, ' ') } },
      });

      if (error) {
        notify.error("Couldn't create your account", error.message);
        return;
      }

      // Email confirmation off → already signed in; on → ask them to confirm.
      if (data.session) {
        applyRememberMe(remember);
        notify.success('Welcome to Starehe SBMS', 'Your patron account is ready.');
        router.push('/patron/dashboard');
        router.refresh();
        return;
      }
      setSentTo(email);
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setSubmitting(false);
    }
  }

  if (sentTo) {
    return (
      <AuthShell title="Check your email" subtitle={null}>
        <div className="rounded-2xl border border-border bg-white p-6">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand">
            <LuMailCheck className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm leading-relaxed text-ink-muted">
            We sent a confirmation link to <span className="font-semibold text-night">{sentTo}</span>. Open it, then sign
            in. Check your spam folder if it hasn&apos;t arrived within a few minutes.
          </p>
          <Link href="/patron/login" className="btn-primary mt-6 w-full">
            Go to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      mode="signup"
      title="Create a patron account"
      subtitle="For club and society patrons. Approver and admin accounts are set up by the administrator — just sign in."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <Input
          id="patronName"
          label="Your full name (patron in charge)"
          placeholder="e.g. Jane Wanjiru Mwangi"
          autoComplete="name"
          error={errors.patronName?.message}
          {...register('patronName')}
        />
        <Input
          id="clubName"
          label="Club / society name"
          placeholder="e.g. Journalism & Media Club"
          error={errors.clubName?.message}
          {...register('clubName')}
        />
        <Input
          id="email"
          type="email"
          label="Email address"
          placeholder="patron@starehe.ac.ke"
          autoComplete="email"
          error={errors.email?.message}
          {...register('email')}
        />
        <div>
          <PasswordInput
            id="password"
            label="Password"
            placeholder="Password"
            autoComplete="new-password"
            error={errors.password?.message}
            {...register('password')}
          />
          <PasswordStrength password={password} context={{ email, clubName, name: patronName }} />
        </div>
        <PasswordInput
          id="confirmPassword"
          label="Confirm password"
          placeholder="Confirm password"
          autoComplete="new-password"
          error={errors.confirmPassword?.message}
          {...register('confirmPassword')}
        />
        <RememberMe hint="Stay signed in on this device. Untick on shared computers." {...register('remember')} />

        <Button type="submit" className="w-full py-3" loading={submitting}>
          Create account
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-ink-muted">
        Already have an account?{' '}
        <Link href="/patron/login" className="font-semibold text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
