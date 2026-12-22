import './globals.css';
import localFont from 'next/font/local';
import ToastProvider from '@/components/ui/ToastProvider';
import NavTracker from '@/components/nav/NavTracker';

// Fonts are stored in the project (app/fonts, Latin subset) and served by
// our own site: no request to Google when a page loads, no render-blocking
// stylesheet, and builds never depend on Google being reachable.
const inter = localFont({
  src: './fonts/inter.woff2',
  weight: '400 700',
  display: 'swap',
  variable: '--font-inter',
});
const jakarta = localFont({
  src: './fonts/jakarta.woff2',
  weight: '500 800',
  display: 'swap',
  variable: '--font-jakarta',
});
const plexMono = localFont({
  src: [
    { path: './fonts/plexmono-400.woff2', weight: '400', style: 'normal' },
    { path: './fonts/plexmono-500.woff2', weight: '500', style: 'normal' },
  ],
  display: 'swap',
  variable: '--font-plex-mono',
});

export const metadata = {
  title: 'Starehe Booking Management System',
  description: 'Digital booking, requisition and approval workflow for school resources.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable} ${plexMono.variable}`}>
      <body>
        <ToastProvider />
        <NavTracker />
        {children}
      </body>
    </html>
  );
}
