'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import notify from '@/lib/notify';
import {
  LuBellRing,
  LuCircleCheck,
  LuCircleX,
  LuClock,
  LuCalendarDays,
  LuMail,
  LuCheckCheck,
  LuTriangleAlert,
  LuOctagonPause,
  LuPlay,
  LuBan,
  LuArrowRight,
  LuChefHat,
  LuClipboardCheck,
} from 'react-icons/lu';
import Button from '@/components/ui/Button';
import BrandLoader from '@/components/brand/BrandLoader';

// Icon, colour and a fallback title for each kind of notification
// (older notifications were stored without a title).
const TYPE_META = {
  booking_approved: { icon: LuCircleCheck, tone: 'text-brand bg-brand-50', title: 'Fully approved' },
  booking_rejected: { icon: LuCircleX, tone: 'text-ember bg-ember-50', title: 'Request not approved' },
  pending_approval: { icon: LuClock, tone: 'text-clay bg-gold-50', title: 'Approval update' },
  upcoming_event: { icon: LuCalendarDays, tone: 'text-night bg-surface-muted', title: 'Upcoming function' },
  resource_returned: { icon: LuCircleCheck, tone: 'text-brand bg-brand-50', title: 'Return recorded' },
  email_sent: { icon: LuMail, tone: 'text-night bg-surface-muted', title: 'Approval email sent' },
  approval_processing_failed: { icon: LuTriangleAlert, tone: 'text-clay bg-gold-50', title: 'Documents need attention' },
  booking_suspended: { icon: LuOctagonPause, tone: 'text-ember bg-ember-50', title: 'Suspended by Director' },
  booking_reinstated: { icon: LuPlay, tone: 'text-brand bg-brand-50', title: 'Suspension lifted' },
  club_suspended: { icon: LuBan, tone: 'text-ember bg-ember-50', title: 'Club suspended by the Director' },
  club_reinstated: { icon: LuPlay, tone: 'text-brand bg-brand-50', title: 'Club reinstated' },
  kitchen_order: { icon: LuChefHat, tone: 'text-clay bg-gold-50', title: 'New requisition to clear' },
  kitchen_cleared: { icon: LuClipboardCheck, tone: 'text-brand bg-brand-50', title: 'Kitchen cleared your requisition' },
};
const FALLBACK = { icon: LuBellRing, tone: 'text-night bg-surface-muted', title: 'Notification' };

function groupOf(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (d >= startOfToday) return 'Today';
  if (now - d < 7 * 86400000) return 'This week';
  return 'Earlier';
}

function timeAgo(dateStr) {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  const units = [
    ['year', 31536000],
    ['month', 2592000],
    ['day', 86400],
    ['hour', 3600],
    ['minute', 60],
  ];
  for (const [label, secs] of units) {
    const value = Math.floor(seconds / secs);
    if (value >= 1) return `${value} ${label}${value > 1 ? 's' : ''} ago`;
  }
  return 'just now';
}

/**
 * The logged-in user's notifications (patrons and approvers share this).
 * Dispatches "notifications:changed" so sidebars can refresh unread badges.
 * bookingLinkBase — e.g. "/approvals/review/": adds a "View booking" link to
 * notifications that belong to a booking.
 */
export default function NotificationsList({ bookingLinkBase } = {}) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    load();
  }, []);

  async function load() {
    const cached = peekCached('/api/notifications');
    if (cached) {
      setNotifications(cached.notifications || []);
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const { data } = await fetchCached('/api/notifications');
      setNotifications(data.notifications || []);
    } catch (err) {
      console.error(err);
      notify.error("Couldn't load notifications", 'Please refresh the page to try again.');
    } finally {
      setLoading(false);
    }
  }

  async function markRead(id) {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    await fetch('/api/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notificationId: id }),
    });
    window.dispatchEvent(new Event('notifications:changed'));
  }

  async function markAllRead() {
    setMarkingAll(true);
    try {
      await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ markAllRead: true }),
      });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      window.dispatchEvent(new Event('notifications:changed'));
    } catch (err) {
      console.error(err);
      notify.error("Couldn't mark all as read", 'Please try again.');
    } finally {
      setMarkingAll(false);
    }
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const shown = filter === 'unread' ? notifications.filter((n) => !n.is_read) : notifications;
  const groups = ['Today', 'This week', 'Earlier']
    .map((label) => ({ label, items: shown.filter((n) => groupOf(n.created_at) === label) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-clay">Inbox</p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-night">Notifications</h1>
          <p className="mt-1 text-sm text-ink-muted">
            {loading ? 'Checking for updates…' : unreadCount > 0 ? `${unreadCount} unread` : "You're all caught up."}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-white p-1" role="tablist" aria-label="Show">
            {[
              ['all', 'All'],
              ['unread', `Unread${unreadCount ? ` (${unreadCount})` : ''}`],
            ].map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  filter === key ? 'bg-night text-white' : 'text-ink-muted hover:text-night'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {unreadCount > 0 && (
            <Button variant="secondary" icon={LuCheckCheck} loading={markingAll} onClick={markAllRead}>
              Mark all read
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <BrandLoader variant="inline" label="Loading notifications" />
      ) : shown.length === 0 ? (
        <div className="rounded-card border border-border bg-white px-6 py-14 text-center">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-surface-muted text-ink-faint">
            <LuBellRing className="h-5 w-5" />
          </span>
          <p className="mt-4 text-sm font-semibold text-night">{filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}</p>
          <p className="mt-1 text-sm text-ink-muted">Updates about bookings and approvals will appear here.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.label}>
              <p className="eyebrow mb-2.5">{g.label}</p>
              <ul className="divide-y divide-border-subtle overflow-hidden rounded-card border border-border bg-white">
                {g.items.map((n) => {
                  const meta = TYPE_META[n.type] || FALLBACK;
                  const Icon = meta.icon;
                  return (
                    <li
                      key={n.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => !n.is_read && markRead(n.id)}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !n.is_read) markRead(n.id);
                      }}
                      className={`relative flex cursor-pointer items-start gap-3.5 px-4 py-4 transition-colors hover:bg-surface-panel sm:px-5 ${
                        n.is_read ? '' : 'bg-brand-50/40'
                      }`}
                    >
                      {!n.is_read && <span className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-brand" aria-hidden="true" />}
                      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${meta.tone}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <p className={`truncate text-sm ${n.is_read ? 'font-medium text-ink' : 'font-semibold text-night'}`}>
                            {n.title || meta.title}
                          </p>
                          <span className="shrink-0 text-[11px] text-ink-faint">{timeAgo(n.created_at)}</span>
                        </div>
                        <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{n.message}</p>
                        {bookingLinkBase && n.booking_id && (
                          <Link
                            href={`${bookingLinkBase}${n.booking_id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (!n.is_read) markRead(n.id);
                            }}
                            className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-dark"
                          >
                            View booking <LuArrowRight className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                      {!n.is_read && <span className="sr-only">Unread</span>}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
