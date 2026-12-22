'use client';

import {
  LuLayoutDashboard,
  LuUsers,
  LuShieldCheck,
  LuBoxes,
  LuChartColumn,
  LuUndo2,
  LuScrollText,
  LuEraser,
} from 'react-icons/lu';
import PortalSidebar from '@/components/layout/PortalSidebar';

const SECTIONS = [
  {
    title: 'Menu',
    items: [
      { href: '/admin', label: 'Overview', icon: LuLayoutDashboard, exact: true },
      { href: '/admin/users', label: 'Users', icon: LuUsers },
      { href: '/admin/clubs', label: 'Clubs', icon: LuShieldCheck },
      { href: '/admin/resources', label: 'Resources', icon: LuBoxes },
    ],
  },
  {
    title: 'Operations',
    items: [
      { href: '/admin/returns', label: 'Returns', icon: LuUndo2 },
      { href: '/admin/reports', label: 'Reports', icon: LuChartColumn },
      { href: '/admin/logs', label: 'Activity Logs', icon: LuScrollText },
    ],
  },
  {
    title: 'System',
    items: [{ href: '/admin/reset', label: 'Clear test data', icon: LuEraser }],
  },
];

/** Admin sidebar. `user` comes from the (server) admin layout. */
export default function AdminSidebar({ user }) {
  return <PortalSidebar portalLabel="Admin Console" sections={SECTIONS} user={user} />;
}
