import KitchenOrders from '@/components/kitchen/KitchenOrders';

export const metadata = { title: 'Requisitions · Kitchen · Starehe SBMS' };

export default function KitchenHomePage() {
  return <KitchenOrders status="pending" />;
}
