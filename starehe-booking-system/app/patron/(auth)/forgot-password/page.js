'use client';

import { useState } from 'react';
import Link from 'next/link';
import notify from '@/lib/notify';
import Input from '@/components/ui/Input';
import Button from '@/components/ui/Button';
import AuthShell from '@/components/auth/AuthShell';
import { createClient } from '@/lib/supabase/client';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!email.trim()) {
      notify.warning('Email address needed', 'Enter the email you sign in with.');
      return;
    }

    setSubmitting(true);
    const supabase = createClient();

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/patron/reset-password`,
      });

      if (error) {
        notify.error("Couldn't send the reset link", error.message);
        return;
      }

      setSent(true);
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="Enter the email you sign in with and we'll send you a link to choose a new password."
      showTeacherLink={false}
    >
      {sent ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-brand-100 bg-brand-50 p-4 text-sm text-brand-700">
            If an account exists for <span className="font-semibold">{email}</span>, a reset link is on its way. Check your
            inbox and spam folder.
          </div>
          <Link href="/patron/login" className="btn-secondary w-full">
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <Input
            id="email"
            type="email"
            label="Email address"
            placeholder="name@starehe.ac.ke"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Button type="submit" className="w-full py-3" loading={submitting}>
            Send reset link
          </Button>
          <p className="pt-2 text-center text-xs text-ink-muted">
            Remembered it?{' '}
            <Link href="/patron/login" className="font-semibold text-brand hover:underline">
              Sign in
            </Link>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
