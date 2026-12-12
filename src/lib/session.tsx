import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase, track, type EventRow, type Profile } from './supabase'
import { clearLocal, isLocalOn, listLocal, setLocalOn, setWantMigrate, wantMigrate } from './local'
import { SAMPLE_CODE, SAMPLE_ID, sampleEvent } from './sample'

type Ctx = {
  ready: boolean
  user: User | null
  profile: Profile | null
  isGuest: boolean
  /** Guest diary kept on this phone only: no account, no Supabase calls. */
  isLocal: boolean
  event: EventRow | null
  setEvent: (e: EventRow | null) => void
  checkIn: (code: string) => Promise<EventRow>
  startGuest: () => Promise<void>
  signInGitHub: () => Promise<void>
  keepWithGitHub: () => Promise<void>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}
const SessionCtx = createContext<Ctx>(null as unknown as Ctx)
export const useSession = () => useContext(SessionCtx)

const EVENT_KEY = 'diary.event'
const redirectTo = () => window.location.origin + window.location.pathname

export function SessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [event, setEventState] = useState<EventRow | null>(null)
  const [isLocal, setIsLocal] = useState(isLocalOn)

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.rpc('sync_my_profile')
    if (data) setProfile(data as Profile)
  }, [])

  const setEvent = useCallback((e: EventRow | null) => {
    setEventState(e)
    if (e) localStorage.setItem(EVENT_KEY, e.id); else localStorage.removeItem(EVENT_KEY)
  }, [])

  const checkIn = useCallback(async (code: string) => {
    if (code.trim().toUpperCase() === SAMPLE_CODE) {
      const e = sampleEvent(); localStorage.removeItem('diary.leftEvent'); setEvent(e); track('check_in', { code: SAMPLE_CODE }); return e
    }
    if (isLocalOn()) throw new Error('Checking in to a real event needs GitHub. Your guest diary stays on this phone; try the Sample night.')
    const { data, error } = await supabase.rpc('check_in', { p_code: code })
    if (error) throw error
    const e = data as EventRow
    localStorage.removeItem('diary.leftEvent')
    setEvent(e)
    track('check_in', { code: e.code })
    return e
  }, [setEvent])

  // No event yet: check in to the event that is open right now (soonest to end).
  const autoCheckIn = useCallback(async () => {
    if (localStorage.getItem('diary.leftEvent')) return
    const now = Date.now(), H2 = 2 * 3600e3
    const { data } = await supabase.from('events').select('*').order('ends_at')
    const open = (data as EventRow[] | null)?.find(e => new Date(e.starts_at).getTime() - H2 <= now && now <= new Date(e.ends_at).getTime() + H2)
    if (open) checkIn(open.code).catch(() => {})
  }, [checkIn])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setUser(data.session?.user ?? null); setReady(true) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null))
    return () => sub.subscription.unsubscribe()
  }, [])

  // Guest on this phone: open the Sample night (or the saved event) without any network call.
  useEffect(() => {
    if (!isLocal || user) return
    const code = new URLSearchParams(window.location.search).get('e')
    if (code) { const u = new URL(window.location.href); u.searchParams.delete('e'); history.replaceState(null, '', u) }
    const saved = localStorage.getItem(EVENT_KEY)
    if (saved === SAMPLE_ID || (!saved && !localStorage.getItem('diary.leftEvent'))) setEvent(sampleEvent())
  }, [isLocal, user]) // eslint-disable-line react-hooks/exhaustive-deps

  // profile + saved event + ?e= link once signed in
  useEffect(() => {
    if (!user) { setProfile(null); return }
    if (isLocalOn()) { setLocalOn(false); setIsLocal(false) }
    if (wantMigrate()) migrateLocal(user.id).finally(() => setWantMigrate(false))
    refreshProfile()
    const code = new URLSearchParams(window.location.search).get('e')
    if (code) {
      checkIn(code).catch(() => autoCheckIn()).finally(() => {
        const u = new URL(window.location.href); u.searchParams.delete('e'); history.replaceState(null, '', u)
      })
      return
    }
    const id = localStorage.getItem(EVENT_KEY)
    if (id === SAMPLE_ID) setEventState(sampleEvent())
    else if (id) {
      supabase.from('event_members').select('events(*)').eq('event_id', id).eq('user_id', user.id).maybeSingle()
        .then(({ data }) => {
          const e = (data as { events: EventRow } | null)?.events
          if (e) setEventState(e); else { localStorage.removeItem(EVENT_KEY); autoCheckIn() }
        })
    } else autoCheckIn()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const startGuest = async () => {
    setLocalOn(true); setIsLocal(true)
  }
  const signInGitHub = async () => {
    await supabase.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: redirectTo() } })
  }
  const keepWithGitHub = async () => {
    track('keep_click')
    if (isLocalOn()) { setWantMigrate(true); return signInGitHub() }
    const { error } = await supabase.auth.linkIdentity({ provider: 'github', options: { redirectTo: redirectTo() } })
    if (error) alert(error.message)
  }
  const signOut = async () => {
    if (isLocalOn()) { setLocalOn(false); setIsLocal(false); setEventState(null); return } // diary stays on the phone
    track('exit')
    await supabase.auth.signOut()
    setEvent(null)
  }

  const isGuest = !!user?.is_anonymous
  return (
    <SessionCtx.Provider value={{ ready, user, profile, isGuest, isLocal, event, setEvent, checkIn, startGuest, signInGitHub, keepWithGitHub, signOut, refreshProfile }}>
      {children}
    </SessionCtx.Provider>
  )
}

/** Upload the guest diary from this phone into the signed-in account, once. */
async function migrateLocal(uid: string) {
  const list = await listLocal().catch(() => [])
  if (!list.length) return
  for (const m of [...list].reverse()) {
    let media_path: string | null = null
    if (m.blob && (m.kind === 'photo' || m.kind === 'voice')) {
      const ext = m.kind === 'photo' ? 'jpg' : (m.media_type ?? '').includes('mp4') ? 'm4a' : 'webm'
      media_path = `${uid}/${m.id}.${ext}`
      const { error } = await supabase.storage.from(m.kind === 'photo' ? 'photos' : 'voice').upload(media_path, m.blob, { contentType: m.media_type ?? undefined, upsert: true })
      if (error) media_path = null
    }
    await supabase.from('moments').insert({
      user_id: uid, event_id: null, kind: m.kind, title: m.title, body: m.body, media_path, media_type: media_path ? m.media_type : null,
      visibility: 'private', created_at: m.created_at,
    })
  }
  await clearLocal()
  track('keep_upload', { n: list.length })
  window.dispatchEvent(new Event('diary:moment'))
}
