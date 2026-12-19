import NotificationsList from '@/components/dashboard/NotificationsList';

export const metadata = { title: 'Notifications · Starehe SBMS' };

export default function ApproverNotificationsPage() {
  return <NotificationsList bookingLinkBase="/approvals/review/" />;
}
