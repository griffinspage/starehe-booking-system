'use client';

import { LuLayoutDashboard, LuListChecks, LuShieldCheck, LuCalendarRange } from 'react-icons/lu';
import PortalSidebar from '@/components/layout/PortalSidebar';

const SECTIONS = [
  {
    title: 'Menu',
    items: [
      { href: '/director', label: 'Overview', icon: LuLayoutDashboard, exact: true },
      { href: '/director/bookings', label: 'All Bookings', icon: LuListChecks },
      { href: '/director/clubs', label: 'Clubs', icon: LuShieldCheck },
    ],
  },
  {
    title: 'Settings',
    items: [{ href: '/director/terms', label: 'Term Dates', icon: LuCalendarRange }],
  },
];

export default function DirectorSidebar({ user }) {
  return <PortalSidebar portalLabel="Director" sections={SECTIONS} user={user} />;
}
