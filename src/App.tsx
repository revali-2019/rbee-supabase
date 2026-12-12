import { useEffect, useState } from 'react'
import { SessionProvider, useSession } from './lib/session'
import { supabase, track } from './lib/supabase'
import { ACCENTS, useTheme } from './lib/theme'
import { Icon } from './ui/Icon'
import Diary from './tabs/diary/Diary'
import MomentSheet from './tabs/diary/MomentSheet'
import Ask from './tabs/ask/Ask'
import People from './tabs/people/People'
import Live from './tabs/live/Live'
import Events from './tabs/events/Events'
import { EventClock } from './tabs/events/EventClock'
import { countLocal } from './lib/local'
import { isSample } from './lib/sample'
import ReplayHero, { MiniReplay } from './replay/Replay'

export type Tab = 'diary' | 'ask' | 'people' | 'live'

export default function App() {
  return <SessionProvider><Root /></SessionProvider>
}

function Root() {
  const theme = useTheme()
  const { ready, user, isLocal } = useSession()
  if (!ready) return <div className="splash"><img className="logo" src="/favicon.svg" alt="" /></div>
  return user || isLocal ? <Shell theme={theme} /> : <Landing />
}

const features = [
  ['Moments, live', 'Notes, photos, voice and commits on one timeline'],
  ['Commits come in by themselves', 'Your repo writes the diary with you'],
  ['Ask AI about your night', 'Search your moments by meaning, in any language'],
  ['People you met', 'Scan a badge or hold phones together. Same repo or co-author? Connected.'],
]

function Landing() {
  const { startGuest, signInGitHub } = useSession()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const faceId = async () => {
    setErr('')
    const { error } = await supabase.auth.signInWithPasskey()
    if (error) setErr(error.message.includes('not_found') || error.message.includes('not registered')
      ? 'No Face ID passkey yet. Sign in with GitHub once, then tap "Add Face ID".' : error.message)
    else track('passkey_signin')
  }
  const go = async () => {
    setBusy(true); setErr('')
    try { await startGuest() } catch (e) { setErr((e as Error).message); setBusy(false) }
  }
  const [wide, setWide] = useState(() => matchMedia('(min-width: 1000px)').matches)
  useEffect(() => {
    const mq = matchMedia('(min-width: 1000px)'); const f = () => setWide(mq.matches)
    mq.addEventListener('change', f); return () => mq.removeEventListener('change', f)
  }, [])
  if (wide) return <ReplayHero onStart={go} busy={busy} actions={<>
    <button className="btn" onClick={signInGitHub}><Icon name="github" size={18} /> GitHub</button>
    <button className="btn" onClick={faceId} disabled={busy}><Icon name="faceid" size={18} /> Face ID</button>
    {err && <p className="rp-err">{err}</p>}
  </>} />
  return (
    <main className="landing">
      <nav className="ld-nav"><a href="/flow/index.html">Under the hood</a><a href="https://github.com/revali-2019/rbee-supabase" aria-label="Source code on GitHub"><Icon name="github" size={16} />GitHub</a></nav>
      <img className="logo" src="/favicon.svg" alt="Hackathon Diary" />
      <h1>Hackathon <span>Diary</span></h1>
      <p className="tag">You build. It keeps the diary.</p>
      <p className="ld-sub">Notes, photos, voice and commits become <b>moments</b> on one live timeline, then a story of your night.</p>
      <MiniReplay />
      <button className="btn grad" onClick={go} disabled={busy}>{busy ? 'Opening your diary…' : 'Start my diary'}</button>
      <p className="muted small onphone">No account needed. A guest diary stays on this phone, with a Sample night to try everything.</p>
      <div className="row2">
        <button className="btn dark" onClick={signInGitHub}><Icon name="github" size={20} /> GitHub</button>
        <button className="btn ghost" onClick={faceId} disabled={busy}><Icon name="faceid" size={20} /> Face ID</button>
      </div>
      {err && <p className="err">{err}</p>}
      <ul className="feats">
        {features.map(([t, s]) => (
          <li key={t}><span className="dot grad" /><span><b>{t}</b><small>{s}</small></span></li>
        ))}
      </ul>
      <p className="foot">Keep your diary with GitHub to save it online, check in to real events, meet people and ask AI. Come back with Face ID.<br />
        Built live with Claude Code at Supabase Builder Day NYC · by{' '}
        <a href="https://github.com/revali-2019/rbee-supabase">Aether Technology Services</a></p>
    </main>
  )
}

function Shell({ theme }: { theme: ReturnType<typeof useTheme> }) {
  const { isGuest, isLocal, event, profile, signOut, keepWithGitHub, user } = useSession()
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || 'diary')
  const [moment, setMoment] = useState(false)
  const [events, setEvents] = useState(false)
  const [accents, setAccents] = useState(false)
  const [exit, setExit] = useState(false)
  const [keep, setKeep] = useState(false)
  const [paused, setPaused] = useState(() => localStorage.getItem('diary.paused') === '1')
  useEffect(() => {
    const f = () => setPaused(localStorage.getItem('diary.paused') === '1')
    window.addEventListener('diary:paused', f)
    return () => window.removeEventListener('diary:paused', f)
  }, [])

  useEffect(() => { history.replaceState(null, '', '#' + tab); track('tab', { tab }) }, [tab])
  useEffect(() => {
    const go = (e: Event) => setTab((e as CustomEvent<Tab>).detail)
    const openEvents = () => setEvents(true)
    window.addEventListener('diary:tab', go)
    window.addEventListener('diary:events', openEvents)
    return () => { window.removeEventListener('diary:tab', go); window.removeEventListener('diary:events', openEvents) }
  }, [])

  // Keep banner: guests, once, after 3 own moments or a photo/milestone
  useEffect(() => {
    if ((!isGuest && !isLocal) || localStorage.getItem('diary.keepSeen')) return
    const check = async () => {
      if (isLocal) { if ((await countLocal()) >= 3) setKeep(true); return }
      if (!user) return
      const { data } = await supabase.from('moments').select('kind').eq('user_id', user.id).neq('kind', 'checkin').limit(10)
      if (data && (data.length >= 3 || data.some(m => m.kind === 'photo' || m.kind === 'milestone'))) setKeep(true)
    }
    check()
    window.addEventListener('diary:moment', check)
    return () => window.removeEventListener('diary:moment', check)
  }, [isGuest, isLocal, user])
  // Face ID: GitHub users without a passkey get a one-time offer
  const [passkeyOffer, setPasskeyOffer] = useState(false)
  const [pkMsg, setPkMsg] = useState('')
  useEffect(() => {
    if (isGuest || !user || localStorage.getItem('diary.passkeySeen') || !window.PublicKeyCredential) return
    supabase.auth.passkey.list().then(({ data }) => { if (!data?.length) setPasskeyOffer(true) })
  }, [isGuest, user])
  const addPasskey = async () => {
    setPkMsg('')
    const { error } = await supabase.auth.registerPasskey()
    if (error) { setPkMsg(error.message); return }
    track('passkey_add'); localStorage.setItem('diary.passkeySeen', '1')
    setPkMsg('Face ID added. Next time tap Face ID on the start page.')
    setTimeout(() => setPasskeyOffer(false), 2500)
  }
  const closeKeep = () => { localStorage.setItem('diary.keepSeen', '1'); setKeep(false) }

  const themeIcon = theme.mode === 'light' ? 'sun' : theme.mode === 'dark' ? 'moon' : 'auto'
  return (
    <div className="shell">
      <header className="top">
        <div className="bar">
          <button className="brand" onClick={() => setAccents(a => !a)} aria-label="Change color">
            <img src="/favicon.svg" alt="" /><b>Hackathon Diary</b>
          </button>
          <div className="actions">
            <button className="hbtn" onClick={theme.cycle} aria-label="Theme"><Icon name={themeIcon} size={18} />{theme.mode[0].toUpperCase() + theme.mode.slice(1)}</button>
            <button className="hbtn" onClick={() => setExit(true)}><Icon name="exit" size={18} />Exit</button>
          </div>
        </div>
        {accents && (
          <div className="accents">
            {ACCENTS.map(a => (
              <button key={a.id} className={'swatch' + (theme.accent === a.id ? ' on' : '')} aria-label={a.name}
                style={{ background: `linear-gradient(135deg, ${a.a1[1]}, ${a.a2[1]})` }}
                onClick={() => { theme.setAccent(a.id); setAccents(false); track('accent', { a: a.id }) }} />
            ))}
          </div>
        )}
        <div className="status">
          <span className={'cap' + (paused ? ' paused' : '')}><i />{paused ? 'Paused' : 'Capturing'}</span>
          <button className="pill" onClick={() => setEvents(true)}>{event ? event.name : 'Check in to an event'} <Icon name="chevron" size={14} /></button>
          <span className="muted">{isLocal ? 'guest' : isGuest ? 'guest diary' : '@' + (profile?.github_login ?? 'you')}</span>
          {(isGuest || isLocal) && <button className="pill gh" onClick={keepWithGitHub}><Icon name="github" size={14} />Keep</button>}
        </div>
        {event && !isSample(event) && <EventClock />}
      </header>

      {keep && (
        <div className="keep">
          <button className="x" onClick={closeKeep} aria-label="Close"><Icon name="close" size={18} /></button>
          <b>This night is worth keeping</b>
          <p>{isLocal ? 'Right now it lives only on this phone. Keep it with GitHub and it opens on any device.' : 'Link GitHub and it opens on any device. Nothing is lost.'}</p>
          <button className="btn dark sm" onClick={() => { closeKeep(); keepWithGitHub() }}><Icon name="github" size={18} />Keep</button>
        </div>
      )}

      {passkeyOffer && (
        <div className="keep">
          <button className="x" onClick={() => { localStorage.setItem('diary.passkeySeen', '1'); setPasskeyOffer(false) }} aria-label="Close"><Icon name="close" size={18} /></button>
          <b>Come back with Face ID</b>
          <p>Add a passkey and open your diary on this phone with a glance. No password.</p>
          <button className="btn grad sm" onClick={addPasskey}><Icon name="faceid" size={18} />Add Face ID</button>
          {pkMsg && <p style={{ margin: '10px 0 0' }}>{pkMsg}</p>}
        </div>
      )}

      <main className="content">
        {tab === 'diary' && <Diary />}
        {tab === 'ask' && <Ask />}
        {tab === 'people' && <People />}
        {tab === 'live' && <Live />}
      </main>

      <nav className="tabbar">
        <TabBtn id="diary" label="Diary" tab={tab} set={setTab} />
        <TabBtn id="ask" label="Ask AI" tab={tab} set={setTab} />
        <button className="moment grad" onClick={() => { setMoment(true); track('moment_open') }} aria-label="New moment"><Icon name="plus" size={28} /></button>
        <TabBtn id="people" label="People" tab={tab} set={setTab} />
        <TabBtn id="live" label="Live + QR" tab={tab} set={setTab} icon="live" />
      </nav>

      {moment && <MomentSheet onClose={() => setMoment(false)} />}
      {events && <Events onClose={() => setEvents(false)} />}
      {exit && (
        <div className="sheet-back" onClick={() => setExit(false)}>
          <div className="sheet" onClick={e => e.stopPropagation()}>
            <div className="sheet-grip" />
            <h2>Leave your diary?</h2>
            <p className="muted">{isLocal ? 'Your guest diary stays on this phone. Start again here any time to pick it up, or keep it with GitHub to open it anywhere.' : isGuest ? 'You are a guest: without GitHub, this diary stays only on this phone and is gone once you leave.' : 'Your diary is kept with GitHub. Sign in again any time.'}</p>
            {(isGuest || isLocal) && <button className="btn dark" onClick={() => { setExit(false); keepWithGitHub() }}><Icon name="github" size={20} />Keep it with GitHub first</button>}
            <button className="btn ghost" onClick={() => { setExit(false); signOut() }}>Exit</button>
            <button className="btn ghost" onClick={() => setExit(false)}>Stay</button>
          </div>
        </div>
      )}
    </div>
  )
}

function TabBtn({ id, label, tab, set, icon }: { id: Tab; label: string; tab: Tab; set: (t: Tab) => void; icon?: string }) {
  return (
    <button className={'tb' + (tab === id ? ' on' : '')} onClick={() => set(id)}>
      <Icon name={icon ?? id} /><span>{label}</span>
    </button>
  )
}
