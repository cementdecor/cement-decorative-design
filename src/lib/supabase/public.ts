import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/**
 * Creates a cookie-free public Supabase client for anonymous catalog queries.
 * Avoids calling `cookies()` so public pages like `/` remain cacheable.
 */
export function createPublicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  return createClient<Database>(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
