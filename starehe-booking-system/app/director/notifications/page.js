import NotificationsList from '@/components/dashboard/NotificationsList';

export const metadata = { title: 'Notifications · Director · Starehe SBMS' };

export default function DirectorNotificationsPage() {
  return <NotificationsList bookingLinkBase="/approvals/review/" />;
}
