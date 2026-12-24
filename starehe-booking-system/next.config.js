/** @type {import('next').NextConfig} */

// This project's own Supabase host (images and live data come only from it).
const SUPABASE_HOST = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host;
  } catch {
    return null;
  }
})();
const supabaseOrigins = SUPABASE_HOST
  ? `https://${SUPABASE_HOST} wss://${SUPABASE_HOST}`
  : 'https://*.supabase.co wss://*.supabase.co';
const isDev = process.env.NODE_ENV !== 'production';

// Browser rules for every page: only this site's own scripts and styles, data
// only to this site and its Supabase project, and the site can't be shown
// inside another site's frame (stops click-jacking).
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${SUPABASE_HOST ? `https://${SUPABASE_HOST}` : 'https://*.supabase.co'}`,
  "font-src 'self' data:",
  `connect-src 'self' data: blob: ${supabaseOrigins}`, // data:/blob: = in-page image conversions
  "frame-src 'self' blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
];

const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false, // don't advertise the framework to scanners
  experimental: {
    // Keep pages the user has just seen for 30 s (dynamic) / 3 min (static),
    // so going back and forth between them is instant. Any action that
    // changes data calls router.refresh(), which clears this cache.
    staleTimes: { dynamic: 30, static: 180 },
  },
  images: {
    // Only profile pictures from this project's own storage may be resized —
    // not images from any other server (closes the image-optimizer attack route).
    remotePatterns: [
      SUPABASE_HOST
        ? { protocol: 'https', hostname: SUPABASE_HOST, pathname: '/storage/v1/object/public/avatars/**' }
        : { protocol: 'https', hostname: '**.supabase.co', pathname: '/storage/v1/object/public/avatars/**' },
    ],
    dangerouslyAllowSVG: false,
    formats: ['image/webp'],
    minimumCacheTTL: 60 * 60 * 24, // resized images are reused for a day
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Pages (not API/PDF responses — browsers' PDF viewers dislike CSP)
      { source: '/((?!api/).*)', headers: [{ key: 'Content-Security-Policy', value: contentSecurityPolicy }] },
      // API answers are private to the signed-in user: never cache them in shared caches
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      // Brand images rarely change: let browsers keep them for a week
      { source: '/brand/:file*', headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }] },
    ];
  },
};

module.exports = nextConfig;
