import Link from 'next/link';
import Image from 'next/image';
import clsx from 'clsx';
import { LuArrowLeft, LuArrowUpRight, LuZap } from 'react-icons/lu';

const POINTS = [
  'One sign-in for patrons, approvers and admin',
  'You land on the dashboard for your role',
  'Every signature tracked until the PDF is issued',
];

/**
 * Shared frame for the sign-in, create-account and password pages.
 * `mode` = 'signin' | 'signup' shows the two-tab switch; omit it for other pages.
 */
export default function AuthShell({ mode, title, subtitle, children, showTeacherLink = true }) {
  return (
    <div className="flex min-h-screen bg-surface-muted">
      {/* Brand panel */}
      <aside className="relative hidden w-[44%] max-w-xl flex-col justify-between bg-night p-12 text-white lg:flex">
        <Link
          href="/"
          className="inline-flex w-fit items-center gap-2 text-xs font-semibold text-white/50 transition-colors hover:text-white"
        >
          <LuArrowLeft className="h-4 w-4" /> Back to home
        </Link>

        <div>
          <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-white p-2.5">
            <Image src="/brand/starehe-crest.png" alt="Starehe crest" width={138} height={171} priority className="h-full w-auto" />
          </span>
          <p className="mt-8 text-[11px] font-semibold uppercase tracking-[0.18em] text-gold-400">Starehe Boys&apos; Centre &amp; School</p>
          <h1 className="mt-3 font-display text-[32px] font-bold leading-tight tracking-tight">
            Booking &amp; approvals for club functions.
          </h1>
          <ul className="mt-8 space-y-3">
            {POINTS.map((p) => (
              <li key={p} className="flex items-center gap-3 text-sm text-white/60">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ember" /> {p}
              </li>
            ))}
          </ul>
        </div>

        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/30">Natulenge Juu · Founded 1959</p>
      </aside>

      {/* Form panel */}
      <main className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8">
        <div className="w-full max-w-[420px]">
          <div className="mb-8 flex items-center justify-between lg:hidden">
            <Link href="/" className="flex items-center gap-2.5">
              <Image src="/brand/starehe-crest.png" alt="Starehe crest" width={138} height={171} priority className="h-10 w-auto" />
              <span className="font-display text-sm font-semibold text-night">Starehe SBMS</span>
            </Link>
            <Link href="/" className="text-xs font-semibold text-ink-muted hover:text-night">
              Home
            </Link>
          </div>

          {mode && (
            <div className="mb-8 grid grid-cols-2 rounded-xl border border-border bg-white p-1 text-sm font-semibold" role="tablist">
              <Link
                href="/patron/login"
                role="tab"
                aria-selected={mode === 'signin'}
                className={clsx(
                  'rounded-lg py-2 text-center transition-colors',
                  mode === 'signin' ? 'bg-night text-white' : 'text-ink-muted hover:text-night'
                )}
              >
                Sign in
              </Link>
              <Link
                href="/patron/signup"
                role="tab"
                aria-selected={mode === 'signup'}
                className={clsx(
                  'rounded-lg py-2 text-center transition-colors',
                  mode === 'signup' ? 'bg-night text-white' : 'text-ink-muted hover:text-night'
                )}
              >
                Create account
              </Link>
            </div>
          )}

          <h2 className="font-display text-2xl font-bold tracking-tight text-night">{title}</h2>
          {subtitle && <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p>}

          <div className="mt-7">{children}</div>

          {showTeacherLink && (
            <Link
              href="/teacher-booking"
              className="group mt-8 flex items-center gap-3 rounded-xl border border-border bg-white px-4 py-3 transition-colors hover:border-ember/40"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-ember-50 text-ember">
                <LuZap className="h-4 w-4" />
              </span>
              <span className="flex-1 text-xs text-ink-muted">
                <span className="block text-sm font-semibold text-night">Teacher booking</span>
                Projectors and labs — no account needed.
              </span>
              <LuArrowUpRight className="h-4 w-4 text-ink-faint group-hover:text-ember" />
            </Link>
          )}
        </div>
      </main>
    </div>
  );
}
