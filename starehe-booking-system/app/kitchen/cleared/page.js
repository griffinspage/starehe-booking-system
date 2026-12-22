import KitchenOrders from '@/components/kitchen/KitchenOrders';

export const metadata = { title: 'Cleared · Kitchen · Starehe SBMS' };

export default function KitchenClearedPage() {
  return <KitchenOrders status="cleared" />;
}
