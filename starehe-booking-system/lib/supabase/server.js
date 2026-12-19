// lib/supabase/server.js
// Supabase client for Server Components, Server Actions, and Route Handlers.
// Reads/writes the auth cookie so the logged-in Club Patron session is available on the server.

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { withFastGetUser } from '@/lib/supabase/fastAuth';

export async function createClient() {
  const cookieStore = await cookies();

  const client = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    {
      cookies: {
        get(name) {
          return cookieStore.get(name)?.value;
        },
        set(name, value, options) {
          try {
            cookieStore.set({ name, value, ...options });
          } catch {
            // Called from a Server Component with no writable cookie store — safe to ignore
            // because middleware refreshes the session on every request.
          }
        },
        remove(name, options) {
          try {
            cookieStore.set({ name, value: '', ...options });
          } catch {
            // See note above.
          }
        },
      },
    }
  );

  // getUser() answered from locally verified claims (see fastAuth.js)
  return withFastGetUser(client);
}
