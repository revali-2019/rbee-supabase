import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase, track, type EventRow, type Profile } from './supabase'

type Ctx = {
  ready: boolean
  user: User | null
  profile: Profile | null
  isGuest: boolean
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

  const refreshProfile = useCallback(async () => {
    const { data } = await supabase.rpc('sync_my_profile')
    if (data) setProfile(data as Profile)
  }, [])

  const setEvent = useCallback((e: EventRow | null) => {
    setEventState(e)
    if (e) localStorage.setItem(EVENT_KEY, e.id); else localStorage.removeItem(EVENT_KEY)
  }, [])

  const checkIn = useCallback(async (code: string) => {
    const { data, error } = await supabase.rpc('check_in', { p_code: code })
    if (error) throw error
    const e = data as EventRow
    setEvent(e)
    track('check_in', { code: e.code })
    return e
  }, [setEvent])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setUser(data.session?.user ?? null); setReady(true) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setUser(s?.user ?? null))
    return () => sub.subscription.unsubscribe()
  }, [])

  // profile + saved event + ?e= link once signed in
  useEffect(() => {
    if (!user) { setProfile(null); return }
    refreshProfile()
    const id = localStorage.getItem(EVENT_KEY)
    if (id) {
      supabase.from('event_members').select('events(*)').eq('event_id', id).eq('user_id', user.id).maybeSingle()
        .then(({ data }) => { const e = (data as { events: EventRow } | null)?.events; if (e) setEventState(e); else localStorage.removeItem(EVENT_KEY) })
    }
    const code = new URLSearchParams(window.location.search).get('e')
    if (code) {
      checkIn(code).catch(() => {}).finally(() => {
        const u = new URL(window.location.href); u.searchParams.delete('e'); history.replaceState(null, '', u)
      })
    }
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const startGuest = async () => {
    const { error } = await supabase.auth.signInAnonymously()
    if (error) throw error
    track('start_guest')
  }
  const signInGitHub = async () => {
    await supabase.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: redirectTo() } })
  }
  const keepWithGitHub = async () => {
    track('keep_click')
    const { error } = await supabase.auth.linkIdentity({ provider: 'github', options: { redirectTo: redirectTo() } })
    if (error) alert(error.message)
  }
  const signOut = async () => {
    track('exit')
    await supabase.auth.signOut()
    setEvent(null)
  }

  const isGuest = !!user?.is_anonymous
  return (
    <SessionCtx.Provider value={{ ready, user, profile, isGuest, event, setEvent, checkIn, startGuest, signInGitHub, keepWithGitHub, signOut, refreshProfile }}>
      {children}
    </SessionCtx.Provider>
  )
}
