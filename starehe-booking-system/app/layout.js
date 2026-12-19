import './globals.css';
import { Inter, Plus_Jakarta_Sans, IBM_Plex_Mono } from 'next/font/google';
import ToastProvider from '@/components/ui/ToastProvider';

// Self-hosted by Next.js at build time: no request to Google when a page
// loads, no render-blocking stylesheet, and text shows immediately (swap).
const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-jakarta',
});
const plexMono = IBM_Plex_Mono({ subsets: ['latin'], weight: ['400', '500'], display: 'swap', variable: '--font-plex-mono' });

export const metadata = {
  title: 'Starehe Booking Management System',
  description: 'Digital booking, requisition and approval workflow for school resources.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${inter.variable} ${jakarta.variable} ${plexMono.variable}`}>
      <body>
        <ToastProvider />
        {children}
      </body>
    </html>
  );
}
