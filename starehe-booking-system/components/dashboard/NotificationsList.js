'use client';

import { peekCached, fetchCached } from '@/lib/clientCache';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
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
} from 'react-icons/lu';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import BrandLoader from '@/components/brand/BrandLoader';

const TYPE_META = {
  booking_approved: { icon: LuCircleCheck, tone: 'text-status-approved bg-brand-50' },
  booking_rejected: { icon: LuCircleX, tone: 'text-status-rejected bg-red-50' },
  pending_approval: { icon: LuClock, tone: 'text-status-pending bg-amber-50' },
  upcoming_event: { icon: LuCalendarDays, tone: 'text-navy-600 bg-navy-50' },
  resource_returned: { icon: LuCircleCheck, tone: 'text-status-approved bg-brand-50' },
  email_sent: { icon: LuMail, tone: 'text-navy-600 bg-navy-50' },
  approval_processing_failed: { icon: LuTriangleAlert, tone: 'text-amber-700 bg-amber-50' },
  booking_suspended: { icon: LuOctagonPause, tone: 'text-ember bg-ember-50' },
  booking_reinstated: { icon: LuPlay, tone: 'text-brand bg-brand-50' },
  club_suspended: { icon: LuBan, tone: 'text-ember bg-ember-50' },
  club_reinstated: { icon: LuPlay, tone: 'text-brand bg-brand-50' },
};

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
      toast.error('Could not load notifications.');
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
      toast.error('Could not mark all as read.');
    } finally {
      setMarkingAll(false);
    }
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <LuBellRing className="h-5 w-5 text-navy-600" />
          <div>
            <h1 className="font-display text-2xl font-semibold text-ink">Notifications</h1>
            <p className="text-sm text-ink-muted">
              {unreadCount > 0 ? `${unreadCount} unread` : 'You are all caught up'}
            </p>
          </div>
        </div>
        {unreadCount > 0 && (
          <Button variant="secondary" icon={LuCheckCheck} loading={markingAll} onClick={markAllRead}>
            Mark all as read
          </Button>
        )}
      </div>

      {loading ? (
        <BrandLoader variant="inline" label="Loading notifications" />
      ) : notifications.length === 0 ? (
        <Card>
          <p className="py-8 text-center text-sm text-ink-faint">No notifications yet.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {notifications.map((n) => {
            const meta = TYPE_META[n.type] || TYPE_META.upcoming_event;
            const Icon = meta.icon;
            return (
              <div
                key={n.id}
                role="button"
                tabIndex={0}
                onClick={() => !n.is_read && markRead(n.id)}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && !n.is_read) markRead(n.id);
                }}
                className={`flex w-full cursor-pointer items-start gap-3 rounded-card border p-4 text-left transition-colors ${
                  n.is_read ? 'border-border bg-white' : 'border-navy-200 bg-navy-50/40'
                }`}
              >
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${meta.tone}`}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="flex-1">
                  <p className={`text-sm ${n.is_read ? 'text-ink-muted' : 'font-medium text-ink'}`}>{n.message}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                    <p className="text-xs text-ink-faint">{timeAgo(n.created_at)}</p>
                    {bookingLinkBase && n.booking_id && (
                      <Link
                        href={`${bookingLinkBase}${n.booking_id}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!n.is_read) markRead(n.id);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:text-brand-dark"
                      >
                        View booking <LuArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
                {!n.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-navy-500" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}