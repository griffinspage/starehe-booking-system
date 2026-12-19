import BrandLoader from '@/components/brand/BrandLoader';

// Shown while this route segment loads (e.g. on a slow connection).
export default function Loading() {
  return <BrandLoader variant="screen" />;
}
