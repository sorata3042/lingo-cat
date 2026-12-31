import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { UserPairProgress } from '@/types/card';

type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

/** Tables and functions from supabase/migrations (hand-written; keep in sync with the SQL). */
export interface Database {
    public: {
        Tables: {
            progress: {
                Row: {
                    user_id: string;
                    pair_key: string;
                    card_id: string;
                    data: Json;
                    repetitions: number;
                    last_reviewed_at: string;
                    updated_at: string;
                };
                Insert: never;
                Update: never;
                Relationships: [];
            };
            user_state: {
                Row: { user_id: string; reset_epoch: number };
                Insert: never;
                Update: never;
                Relationships: [];
            };
        };
        Views: { [_ in never]: never };
        Functions: {
            merge_progress: { Args: { entries: UserPairProgress[]; expected_epoch: number }; Returns: undefined };
            reset_progress: { Args: Record<string, never>; Returns: number };
        };
        Enums: { [_ in never]: never };
        CompositeTypes: { [_ in never]: never };
    };
}

export type LingoCatSupabase = SupabaseClient<Database>;

let client: LingoCatSupabase | null | undefined;

export function getSupabase(): LingoCatSupabase | null {
    if (client !== undefined) return client;
    // Next.js only inlines env vars that are written out literally.
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    client =
        url && key
            ? createClient<Database>(url, key, {
                  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
              })
            : null;
    return client;
}
