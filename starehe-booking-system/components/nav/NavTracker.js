'use client';

// Feeds every route change to lib/navHistory so Back buttons can decide
// between the browser's history and their fallback page. Renders nothing.

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { recordPath, startNavTracking } from '@/lib/navHistory';

export default function NavTracker() {
  const pathname = usePathname();

  useEffect(() => {
    startNavTracking();
  }, []);

  useEffect(() => {
    if (pathname) recordPath(pathname);
  }, [pathname]);

  return null;
}
