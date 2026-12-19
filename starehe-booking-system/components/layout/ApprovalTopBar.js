'use client';

import { useRouter } from 'next/navigation';
import { LuLogOut } from 'react-icons/lu';
import { createClient } from '@/lib/supabase/client';
import { clearClientCache } from '@/lib/clientCache';
import { Crest } from '@/components/layout/PortalSidebar';

/** Slim header for admins opening a read-only approval review page. */
export default function ApprovalTopBar() {
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    clearClientCache();
    router.push('/patron/login');
    router.refresh();
  }

  return (
    <header className="bg-night px-6 py-3.5 text-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between">
        <div className="flex items-center gap-3">
          <Crest size={34} />
          <div className="leading-tight">
            <p className="font-display text-[15px] font-semibold">Starehe SBMS</p>
            <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-gold-400">Approval review</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold text-white/60 transition-colors hover:bg-ember/15 hover:text-ember-300"
        >
          <LuLogOut className="h-4 w-4" /> Sign out
        </button>
      </div>
    </header>
  );
}
