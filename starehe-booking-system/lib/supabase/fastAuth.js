// lib/supabase/fastAuth.js
// Speeds up "who is signed in?" checks.
//
// supabase.auth.getUser() makes a network round trip to Supabase Auth on
// every call — and the app calls it in middleware, layouts, pages and API
// routes, so a single page could wait on several of them. getClaims()
// verifies the signed session token locally (using the project's cached
// public signing keys), and only falls back to the network for projects
// still on legacy shared-secret JWT keys — so it is never less secure.
//
// Server code only ever reads user.id, so we answer getUser() from the
// verified claims. The returned shape matches getUser()'s.

export function withFastGetUser(supabase) {
  const original = supabase.auth.getUser.bind(supabase.auth);

  supabase.auth.getUser = async (jwt) => {
    if (jwt) return original(jwt); // explicit token: keep exact behaviour
    try {
      const { data, error } = await supabase.auth.getClaims();
      const claims = data?.claims;
      if (error || !claims?.sub) return { data: { user: null }, error: error || null };
      return {
        data: {
          user: {
            id: claims.sub,
            email: claims.email,
            role: claims.role,
            app_metadata: claims.app_metadata || {},
            user_metadata: claims.user_metadata || {},
            aud: claims.aud,
          },
        },
        error: null,
      };
    } catch {
      return original();
    }
  };

  return supabase;
}
