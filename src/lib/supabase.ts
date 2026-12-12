import { createClient } from '@supabase/supabase-js'

export const SUPABASE_URL = 'https://zenkexfpipwtxyoocies.supabase.co'
// Publishable key: safe in the browser; RLS protects every table.
export const SUPABASE_KEY = 'sb_publishable_sdKAfdCbZ9LISN8tje_PnA_m1SH3APo'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, experimental: { passkey: true } },
})

/** Fire-and-forget usage event (feeds the Live tab). */
export function track(name: string, props: Record<string, unknown> = {}) {
  // getSession reads the stored session (no network); guests on the phone have none, so nothing is sent.
  supabase.auth.getSession().then(({ data }) => {
    const u = data.session?.user
    if (!u) return
    supabase.from('app_events').insert({ name, props, user_id: u.id }).then(() => {})
  })
}

export type Profile = {
  id: string; display_name: string | null; avatar_url: string | null
  github_login: string | null; linkedin_url: string | null; face_seed: string | null
}
export type EventRow = {
  id: string; code: string; name: string; venue: string | null
  starts_at: string; ends_at: string; host_id: string | null; clock_started_at: string | null; clock_minutes?: number
}
export type Moment = {
  id: string; user_id: string; event_id: string | null
  kind: 'note' | 'milestone' | 'prompt' | 'photo' | 'voice' | 'commit' | 'deploy' | 'checkin'
  title: string | null; body: string | null; media_path: string | null; media_type: string | null
  sha: string | null; url: string | null; visibility: 'private' | 'event'
  transcript: string | null; created_at: string
}
