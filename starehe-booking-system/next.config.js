/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Keep pages the user has just seen for 30 s (dynamic) / 3 min (static),
    // so going back and forth between them is instant. Any action that
    // changes data calls router.refresh(), which clears this cache.
    staleTimes: { dynamic: 30, static: 180 },
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**.supabase.co',
      },
    ],
  },
};

module.exports = nextConfig;
