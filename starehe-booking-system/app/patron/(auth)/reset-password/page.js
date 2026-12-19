'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import notify from '@/lib/notify';
import Button from '@/components/ui/Button';
import PasswordInput from '@/components/ui/PasswordInput';
import PasswordStrength from '@/components/auth/PasswordStrength';
import AuthShell from '@/components/auth/AuthShell';
import BrandLoader from '@/components/brand/BrandLoader';
import { createClient } from '@/lib/supabase/client';
import { passwordProblem } from '@/utils/passwordPolicy';

// Reached only via the link in the password-reset email. Supabase's client
// library exchanges the token in the URL for a temporary recovery session —
// by the time this component mounts, supabase.auth has a session for the
// account being reset.

export default function ResetPasswordPage() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const supabase = createClient();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setSessionReady(true);
        setEmail(session?.user?.email || '');
      }
    });

    // Fallback: a session may already exist (e.g. on a fast reload).
    supabase.auth.getSession().then(({ data }) => {
      if (data.session) {
        setSessionReady(true);
        setEmail(data.session.user?.email || '');
      }
    });

    return () => listener.subscription.unsubscribe();
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();

    const next = {};
    const problem = passwordProblem(password, { email });
    if (problem) next.password = problem;
    if (password !== confirmPassword) next.confirmPassword = 'Passwords do not match.';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    const supabase = createClient();

    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        notify.error("Couldn't update your password", error.message);
        return;
      }

      notify.success('Password updated', 'Sign in with your new password.');
      await supabase.auth.signOut({ scope: 'local' });
      router.push('/patron/login');
    } catch (err) {
      console.error(err);
      notify.network();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell title="Set a new password" subtitle="Choose a strong password you haven't used before." showTeacherLink={false}>
      {!sessionReady ? (
        <BrandLoader variant="inline" label="Verifying your reset link" />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <PasswordInput
              id="password"
              label="New password"
              placeholder="Password"
              autoComplete="new-password"
              value={password}
              error={errors.password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <PasswordStrength password={password} context={{ email }} />
          </div>
          <PasswordInput
            id="confirmPassword"
            label="Confirm new password"
            placeholder="Confirm password"
            autoComplete="new-password"
            value={confirmPassword}
            error={errors.confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <Button type="submit" className="w-full py-3" loading={submitting}>
            Update password
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
