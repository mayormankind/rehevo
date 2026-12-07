import { createClient } from "@supabase/supabase-js";
import { env, serverEnv } from "@/env";

/**
 * Service-role client. Server-only — bypasses RLS and can call admin APIs
 * like generateLink/createUser. Never import from client components.
 */
export function createAdminClient() {
  if (!serverEnv.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  }

  return createClient(
    env.NEXT_PUBLIC_SUPABASE_URL!,
    serverEnv.SUPABASE_SERVICE_ROLE_KEY,
    {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    }
  );
}
