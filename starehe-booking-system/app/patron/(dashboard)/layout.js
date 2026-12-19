import Sidebar from '@/components/layout/Sidebar';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export default async function PatronLayout({ children }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile = null;
  if (user) {
    const { data } = await supabase.from('users').select('full_name, club_name, email').eq('id', user.id).single();
    profile = data;
  }

  const sidebarUser = {
    name: profile?.full_name || profile?.club_name || 'Club Patron',
    detail: profile?.full_name ? profile?.club_name : profile?.email,
  };

  return (
    <div className="min-h-screen bg-surface-muted lg:flex">
      <Sidebar user={sidebarUser} />
      <main className="min-w-0 flex-1">
        <div className="mx-auto max-w-6xl px-5 py-8 lg:px-10 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
