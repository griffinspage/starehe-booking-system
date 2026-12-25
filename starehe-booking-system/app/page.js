import Link from 'next/link';
import Image from 'next/image';
import { APPROVAL_CHAIN, APPROVAL_MODE, ROLE_SHORT, prerequisitesFor } from '@/utils/approvalStages';
import {
  LuArrowRight,
  LuArrowUpRight,
  LuCalendarCheck,
  LuTable,
  LuClipboardList,
  LuSignature,
  LuFileCheck,
  LuProjector,
  LuBus,
  LuMonitor,
  LuUsers,
  LuShieldCheck,
  LuZap,
} from 'react-icons/lu';

const STEPS = [
  { icon: LuCalendarCheck, title: 'Book the resources', text: 'At least three days before the function.' },
  { icon: LuTable, title: 'Master list', text: 'The students attending and the departure time.' },
  { icon: LuClipboardList, title: 'Requisition', text: 'Buses, projectors, labs and the return time.' },
  {
    icon: LuSignature,
    title: APPROVAL_MODE === 'parallel' ? 'Four Senior Masters together, then Welfare' : 'Five signatures, in order',
    text: null,
  },
  { icon: LuFileCheck, title: 'Signed PDF', text: 'Emailed to the patron, ready to share.' },
];

const CHAIN = APPROVAL_CHAIN.map((role) => ({ role, label: ROLE_SHORT[role] }));

const AUDIENCES = [
  {
    icon: LuUsers,
    tile: 'bg-brand text-white',
    title: 'Club patrons',
    text: 'Book functions, fill in the master list and requisition, and follow every signature until the approved PDF arrives.',
    links: [
      { href: '/patron/login', label: 'Sign in' },
      { href: '/patron/signup', label: 'Create an account' },
    ],
  },
  {
    icon: LuShieldCheck,
    tile: 'bg-night text-white',
    title: 'Senior Masters, Welfare & Principal',
    text: 'Work through a queue of requests, flag students, and approve with a saved signature in one click.',
    links: [{ href: '/patron/login', label: 'Sign in' }],
  },
  {
    icon: LuZap,
    tile: 'bg-ember text-white',
    title: 'Teachers',
    text: 'Reserve a projector or a computer lab for a lesson in under a minute. No account needed.',
    links: [{ href: '/teacher-booking', label: 'Quick booking' }],
  },
];

const RESOURCES = [
  { icon: LuProjector, label: 'Projectors' },
  { icon: LuBus, label: 'School buses' },
  { icon: LuMonitor, label: 'Computer labs' },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-butter-50 font-body text-ink">
      {/* ── Header ─────────────────────────────────────────────── */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5 lg:px-8">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/brand/starehe-crest.png" alt="Starehe crest" width={138} height={171} priority className="h-11 w-auto" />
          <div className="leading-tight">
            <p className="font-display text-[15px] font-semibold text-night">Starehe Boys&apos; Centre</p>
            <p className="text-[11px] font-medium text-ink-faint">Booking Management System</p>
          </div>
        </Link>
        <nav className="flex items-center gap-1 sm:gap-2">
          <a href="#how-it-works" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:text-night md:block">
            How it works
          </a>
          <Link href="/teacher-booking" className="hidden rounded-lg px-3 py-2 text-sm font-medium text-ink-muted hover:text-night sm:block">
            Teacher booking
          </Link>
          <Link href="/patron/login" className="btn-dark px-4 py-2">
            Sign in
          </Link>
        </nav>
      </header>

      {/* ── Hero ───────────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 pb-16 pt-10 lg:px-8 lg:pb-24 lg:pt-16">
        <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.18em] text-clay">
              <span className="h-px w-8 bg-ember" /> Student Welfare Office
            </p>
            <h1 className="mt-6 font-display text-4xl font-bold leading-[1.08] tracking-tight text-night sm:text-5xl lg:text-[58px]">
              Club functions, booked and <span className="text-ember">signed off</span> in one place.
            </h1>
            <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-muted">
              Book projectors, school buses and computer labs, send the master list and requisition, and track every
              signature from SM1 to the Welfare Head — without chasing paper around the school.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/patron/login" className="btn-primary px-6 py-3">
                Sign in <LuArrowRight className="h-4 w-4" />
              </Link>
              <Link href="/patron/signup" className="btn-secondary px-6 py-3">
                Create a patron account
              </Link>
            </div>
            <p className="mt-4 text-xs text-ink-faint">One sign-in for everyone — you&apos;ll land on the dashboard for your role.</p>

            <Link
              href="/teacher-booking"
              className="group mt-10 flex max-w-xl items-center gap-4 rounded-2xl border border-border bg-white p-4 transition-colors hover:border-ember/40"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-ember-50 text-ember">
                <LuZap className="h-5 w-5" />
              </span>
              <span className="flex-1">
                <span className="block text-sm font-semibold text-night">Teacher? Book a projector or lab now</span>
                <span className="block text-xs text-ink-muted">No account or sign-in needed.</span>
              </span>
              <LuArrowUpRight className="h-5 w-5 text-ink-faint transition-colors group-hover:text-ember" />
            </Link>
          </div>

          {/* Approval flow card */}
          <div className="lg:col-span-5" id="how-it-works">
            <div className="rounded-[28px] bg-night p-7 text-white sm:p-8">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-400">How a function is approved</p>
                <span className="rounded-full border border-white/10 px-2.5 py-1 text-[10px] font-medium text-white/50">5 steps</span>
              </div>

              <ol className="mt-7 space-y-0">
                {STEPS.map(({ icon: Icon, title, text }, i) => {
                  const last = i === STEPS.length - 1;
                  return (
                    <li key={title} className="relative flex gap-4 pb-6 last:pb-0">
                      {!last && <span className="absolute left-[19px] top-10 h-[calc(100%-2.5rem)] w-px bg-white/10" aria-hidden="true" />}
                      <span
                        className={
                          last
                            ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand text-white'
                            : 'flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-white/80'
                        }
                      >
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <div className="pt-1.5">
                        <p className="text-sm font-semibold text-white">{title}</p>
                        {text ? (
                          <p className="mt-0.5 text-xs leading-relaxed text-white/50">{text}</p>
                        ) : (
                          <div className="mt-2.5 flex flex-wrap items-center gap-1">
                            {CHAIN.map((c, idx) => (
                              <span key={c.role} className="flex items-center gap-1">
                                <span className="rounded-md bg-white/[0.06] px-1.5 py-1 text-[10.5px] font-semibold text-white/80">{c.label}</span>
                                {idx < CHAIN.length - 1 && prerequisitesFor(CHAIN[idx + 1].role).includes(c.role) && (
                                  <LuArrowRight className="h-3 w-3 text-ember" />
                                )}
                              </span>
                            ))}
                            <span className="text-[10.5px] text-white/50">+ Principal and Director, when the patron asks</span>
                          </div>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* ── What you can book ──────────────────────────────────── */}
      <section className="border-y border-border bg-white">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-7 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <p className="eyebrow">What you can book</p>
          <ul className="flex flex-wrap gap-x-10 gap-y-4">
            {RESOURCES.map(({ icon: Icon, label }) => (
              <li key={label} className="flex items-center gap-2.5 text-sm font-semibold text-night">
                <Icon className="h-5 w-5 text-clay" /> {label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* ── Who it's for ───────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-6 py-20 lg:px-8">
        <div className="max-w-2xl">
          <p className="eyebrow text-clay">Who it&apos;s for</p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-night">Everyone in the process, on the same page.</h2>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
          {AUDIENCES.map(({ icon: Icon, tile, title, text, links }) => (
            <div key={title} className="flex flex-col rounded-2xl border border-border bg-white p-6">
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl ${tile}`}>
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="mt-5 font-display text-lg font-semibold text-night">{title}</h3>
              <p className="mt-2 flex-1 text-sm leading-relaxed text-ink-muted">{text}</p>
              <div className="mt-6 flex flex-wrap gap-x-5 gap-y-2 border-t border-border-subtle pt-4">
                {links.map((l) => (
                  <Link key={l.href} href={l.href} className="group inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:text-brand-dark">
                    {l.label} <LuArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ── About ──────────────────────────────────────────────── */}
      <section className="bg-butter">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-6 py-16 md:grid-cols-12 lg:px-8">
          <div className="flex justify-center md:col-span-3 md:justify-start">
            <span className="flex rounded-2xl bg-white p-4">
              <Image src="/brand/starehe-crest.png" alt="" width={138} height={171} className="h-28 w-auto" />
            </span>
          </div>
          <div className="md:col-span-9">
            <p className="eyebrow text-clay">About Starehe · Since 1959</p>
            <p className="mt-4 text-sm leading-relaxed text-ink-muted sm:text-base">
              Founded in 1959 by Dr. Geoffrey William Griffin, Geoffrey Gatama Geturo and Joseph Kamiru Gikubu, Starehe began
              as a rescue centre for orphaned and vulnerable boys. Swahili for &quot;tranquility&quot; or &quot;comfort&quot;, Starehe is
              guided by its mission: <em className="text-night">&quot;To provide care and education for boys in need and inspire them to
              transform into productive and exemplary members of society.&quot;</em>
            </p>
          </div>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────────── */}
      <footer className="bg-night text-white/50">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-white p-1">
              <Image src="/brand/starehe-crest.png" alt="" width={138} height={171} className="h-full w-auto" />
            </span>
            <div className="leading-tight">
              <p className="text-sm font-semibold text-white">Starehe Boys&apos; Centre &amp; School</p>
              <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-gold-400">Natulenge Juu</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <Link href="/patron/login" className="hover:text-white">Sign in</Link>
            <Link href="/patron/signup" className="hover:text-white">Create account</Link>
            <Link href="/teacher-booking" className="hover:text-white">Teacher booking</Link>
          </div>
        </div>
        <div className="border-t border-white/5">
          <p className="mx-auto max-w-6xl px-6 py-5 text-xs lg:px-8">
            © {new Date().getFullYear()} Starehe Boys&apos; Centre &amp; School. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
