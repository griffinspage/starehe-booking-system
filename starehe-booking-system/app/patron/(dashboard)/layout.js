import Sidebar from '@/components/layout/Sidebar';
import { createClient } from '@/lib/supabase/server';
import { realPatronName } from '@/utils/patronName';

export const dynamic = 'force-dynamic';

export default async function PatronLayout({ children }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let profile = null;
  let patron = null;
  if (user) {
    const [{ data }, { data: cp }] = await Promise.all([
      supabase.from('users').select('full_name, club_name, email').eq('id', user.id).single(),
      supabase.from('club_patrons').select('patron_name').eq('id', user.id).maybeSingle(),
    ]);
    profile = data;
    patron = cp;
  }

  const name = realPatronName({ patronName: patron?.patron_name, fullName: profile?.full_name, clubName: profile?.club_name });
  const sidebarUser = {
    name: name || profile?.club_name || 'Club Patron',
    detail: name ? profile?.club_name : profile?.email,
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
