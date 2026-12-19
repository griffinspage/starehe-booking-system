import DirectorSidebar from '@/components/layout/DirectorSidebar';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

// Middleware already restricts /director/** to the director role.
export default async function DirectorLayout({ children }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile = null;
  if (user) {
    const { data } = await supabase.from('users').select('full_name, email').eq('id', user.id).single();
    profile = data;
  }

  return (
    <div className="min-h-screen bg-surface-muted lg:flex">
      <DirectorSidebar user={{ name: profile?.full_name || 'Director', detail: 'Director' }} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
