'use client';

import {
  LuLayoutDashboard,
  LuCalendarPlus,
  LuTable,
  LuClipboardList,
  LuListChecks,
  LuBellRing,
  LuBoxes,
  LuUserRound,
} from 'react-icons/lu';
import PortalSidebar from '@/components/layout/PortalSidebar';

const SECTIONS = [
  {
    title: 'Menu',
    items: [
      { href: '/patron/dashboard', label: 'Dashboard', icon: LuLayoutDashboard },
      { href: '/patron/book-resource', label: 'Book Resources', icon: LuCalendarPlus },
      { href: '/patron/master-list', label: 'Master List', icon: LuTable },
      { href: '/patron/requisition', label: 'Requisition Form', icon: LuClipboardList },
      { href: '/patron/my-bookings', label: 'My Bookings', icon: LuListChecks },
    ],
  },
  {
    title: 'General',
    items: [
      { href: '/patron/notifications', label: 'Notifications', icon: LuBellRing },
      { href: '/patron/inventory', label: 'Inventory', icon: LuBoxes },
      { href: '/patron/profile', label: 'Profile', icon: LuUserRound },
    ],
  },
];

/** Club patron sidebar. `user` comes from the (server) patron layout. */
export default function Sidebar({ user }) {
  return <PortalSidebar portalLabel="Club Patron" sections={SECTIONS} user={user} />;
}
