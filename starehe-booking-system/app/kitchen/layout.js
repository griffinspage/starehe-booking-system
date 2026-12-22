import KitchenSidebar from '@/components/layout/KitchenSidebar';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// Middleware already restricts /kitchen/** to the kitchen role.
export default async function KitchenLayout({ children }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile = null;
  if (user) {
    const { data } = await supabase.from('users').select('full_name').eq('id', user.id).single();
    profile = data;
  }

  return (
    <div className="min-h-screen bg-surface-muted lg:flex">
      <KitchenSidebar user={{ name: profile?.full_name || 'Kitchen', detail: 'Kitchen Department' }} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
