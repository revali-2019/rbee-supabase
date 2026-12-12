import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { useSession } from '../../lib/session'
import { supabase, track } from '../../lib/supabase'
import { Icon } from '../../ui/Icon'
import { isSample } from '../../lib/sample'
import './live.css'

const APP_URL = 'https://rbee-supabase.vercel.app/'
const REPO_URL = 'https://github.com/revali-2019/rbee-supabase'
type View = 'share' | 'live' | 'supabase'

type Stats = {
  diaries: number; guests: number; github: number; members: number
  moments: number; moments_hour: number; photos: number; voice: number; commits: number
  asks: number; connections: number; graph_nodes: number
  app_events: number; app_events_minute: number; tables: number; tables_rls: number
}

/** Poll live_stats every 15 s while its view is on screen and the page is visible; time the round trip. */
function useLiveStats(eventId: string | null, on: boolean) {
  const [stats, setStats] = useState<Stats | null>(null)
  const [ms, setMs] = useState<number | null>(null)
  useEffect(() => {
    if (!on) return
    let alive = true
    const load = async () => {
      if (document.hidden) return
      const t = performance.now()
      const { data } = await supabase.rpc('live_stats', { p_event: eventId })
      if (!alive || !data) return
      setMs(Math.round(performance.now() - t))
      setStats(data as Stats)
    }
    load()
    const id = setInterval(load, 15000)
    const vis = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', vis)
    return () => { alive = false; clearInterval(id); document.removeEventListener('visibilitychange', vis) }
  }, [eventId, on])
  return { stats, ms }
}

/** Realtime Presence on public channel 'live': who has the app open right now. */
function usePresence(userId: string | undefined) {
  const [here, setHere] = useState<number | null>(null)
  useEffect(() => {
    if (!userId) return
    const ch = supabase.channel('live', { config: { presence: { key: userId } } })
    ch.on('presence', { event: 'sync' }, () => setHere(Object.keys(ch.presenceState()).length))
      .subscribe(s => { if (s === 'SUBSCRIBED') ch.track({ at: Date.now() }) })
    return () => { supabase.removeChannel(ch) }
  }, [userId])
  return here
}

export default function Live() {
  const { user, event, isLocal, keepWithGitHub } = useSession()
  const [view, setView] = useState<View>('share')
  // Guests on the phone make no server calls; signed-in users fetch numbers only on the Live and Supabase views.
  const { stats, ms } = useLiveStats(isSample(event) ? null : event?.id ?? null, !isLocal && view !== 'share')
  const here = usePresence(view === 'live' ? user?.id : undefined)
  const pick = (v: View) => { setView(v); track('live_view', { v }) }
  return (
    <section className="tab live">
      <a className="card lv-flow" href="/flow/index.html" target="_blank" rel="noopener" onClick={() => track('open_flow')}>
        <span className="lv-flow-ic grad">▶</span>
        <span><b>Under the hood</b><small>Flow diagram: every tap, step by step through Supabase</small></span>
      </a>
      <div className="lv-seg" role="tablist">
        {([['share', 'Share'], ['live', 'Live now'], ['supabase', 'Supabase']] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} className={view === id ? 'on' : ''} onClick={() => pick(id)}>{label}</button>
        ))}
      </div>
      {view === 'share' && <Share />}
      {view !== 'share' && isLocal && (
        <div className="card"><p className="muted">Live numbers come from Supabase, so they show once you keep your diary with GitHub. Your guest diary stays on this phone.</p>
          <button className="btn dark sm" onClick={keepWithGitHub}>Keep with GitHub</button></div>
      )}
      {view === 'live' && <LiveNow stats={stats} ms={ms} here={here} />}
      {view === 'supabase' && <SupabaseView stats={stats} />}
    </section>
  )
}

/* ---------- Share ---------- */

function Qr({ text, size, dark = '#121626' }: { text: string; size: number; dark?: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    QRCode.toDataURL(text, { margin: 1, width: size * 3, color: { dark, light: '#ffffff' }, errorCorrectionLevel: 'M' }).then(setSrc)
  }, [text, size, dark])
  return src ? <img className="lv-qr" src={src} width={size} height={size} alt={'QR code for ' + text} style={{ width: size, height: size }} /> : <div className="lv-qr" style={{ width: size, height: size }} />
}

function Share() {
  const { event } = useSession()
  const appUrl = event ? `${APP_URL}?e=${event.code}` : APP_URL
  const [submitted, setSubmitted] = useState(() => localStorage.getItem('diary.submitted') === '1')
  const [copied, setCopied] = useState(false)
  const toggle = () => {
    const v = !submitted
    setSubmitted(v); localStorage.setItem('diary.submitted', v ? '1' : '0'); track('submitted', { v })
  }
  const invite = async () => {
    track('invite')
    const data = { title: 'Hackathon Diary', text: 'Start your hackathon diary', url: appUrl }
    if (navigator.share) { try { await navigator.share(data) } catch { /* cancelled */ } return }
    await navigator.clipboard?.writeText(appUrl).catch(() => {})
    setCopied(true); setTimeout(() => setCopied(false), 1800)
  }
  return (
    <>
      <div className="card qr-card">
        <div className="qr-frame grad"><Qr text={appUrl} size={200} /></div>
        <h2>Scan to start your diary</h2>
        <p className="muted small">{appUrl.replace('https://', '')}{event ? ` · checks you in to ${event.name}` : ''}</p>
      </div>
      <div className="card proj">
        <div className="proj-head">
          <span className="eyebrow">My project</span>
          <button className={'pill sub' + (submitted ? ' on' : '')} onClick={toggle} aria-pressed={submitted}>
            <i className={submitted ? 'tick on' : 'tick'} />{submitted ? 'Submitted' : 'I submitted'}
          </button>
        </div>
        <h3>Hackathon Diary</h3>
        <p className="muted small"><b className="built">Built tonight:</b> a diary that records your hackathon (notes, voice, photos, commits) and replays it as your portfolio.</p>
        <div className="links">
          <a href={APP_URL} target="_blank" rel="noreferrer"><Icon name="live" size={16} />App</a>
          <a href={REPO_URL} target="_blank" rel="noreferrer"><Icon name="github" size={16} />Repo</a>
        </div>
        <button className="btn grad" onClick={invite}><Icon name="people" size={20} />{copied ? 'Link copied' : 'Invite a friend'}</button>
      </div>
      <div className="card repo-card">
        <Qr text={REPO_URL} size={96} />
        <div>
          <b>Open source</b>
          <p className="muted small">Scan for the code: github.com/revali-2019/rbee-supabase</p>
        </div>
      </div>
    </>
  )
}

/* ---------- Live now ---------- */

function LiveNow({ stats, ms, here }: { stats: Stats | null; ms: number | null; here: number | null }) {
  const n = (v: number | undefined | null) => (v == null ? '…' : v.toLocaleString())
  const s = stats
  const tiles: [string, string, string, boolean?][] = [
    [n(here), 'here right now', 'Realtime Presence', true],
    [n(s?.diaries), 'diaries', s ? `${s.guests} guest · ${s.github} GitHub` : ''],
    [n(s?.moments), 'moments', s ? `${s.moments_hour} in the last hour` : ''],
    [n(s?.app_events), 'events logged', s ? `${s.app_events_minute} in the last minute` : ''],
    [n(s?.photos), 'photos', 'private Storage'],
    [n(s?.voice), 'voice notes', 'transcribed by a queue'],
    [n(s?.commits), 'commits', 'synced by Cron'],
    [n(s?.connections), 'people met', 'badge scans'],
  ]
  return (
    <>
      <div className="tiles">
        {tiles.map(([v, label, sub, big]) => (
          <div key={label} className={'card tile' + (big ? ' big' : '')}>
            <b className="num">{v}</b>
            <span className="lbl">{label}</span>
            <small className="muted">{big && <i className="live-dot" />}{sub}</small>
          </div>
        ))}
      </div>
      <div className="card tile wide">
        <b className="num">{s ? `${s.tables_rls}/${s.tables}` : '…'}</b>
        <span className="lbl">tables locked by RLS</span>
        <small className="muted">Row Level Security on every table: you only see your own diary</small>
      </div>
      <p className="did"><i className="live-dot" />Supabase did this in <b>{ms ?? '…'} ms</b> · refreshes every 3 s</p>
    </>
  )
}

/* ---------- Supabase ---------- */

type Product = { id: string; name: string; line: string; detail: string }

function products(s: Stats | null): Product[] {
  return [
    { id: 'auth', name: 'Auth', line: 'Anonymous guests + GitHub linking; passkeys planned', detail: `${s ? s.guests : '…'} guests started with no sign-up; linkIdentity keeps the same diary when they add GitHub.` },
    { id: 'db', name: 'Postgres + RLS', line: `${s ? s.tables : '…'} tables, every one behind Row Level Security`, detail: 'Policies check auth.uid(): your moments are yours; shared ones only reach members of the same event.' },
    { id: 'rt', name: 'Realtime', line: 'Postgres changes, Presence, private Broadcast for the event clock', detail: 'New moments and connections stream in without reload; Presence counts who is here; Cron broadcasts event marks.' },
    { id: 'storage', name: 'Storage', line: 'Private photos + voice, signed URLs', detail: 'Every path starts with your user id; RLS on storage.objects; readers get short-lived signed URLs.' },
    { id: 'fn', name: 'Edge Functions', line: 'ask-ai, voice-index, graph-index, github-sync, make-memory', detail: 'Deno functions verify the caller, call Gemini or Claude and write back with the service role.' },
    { id: 'cron', name: 'Cron', line: 'Checks queues every 10-15 s; calls a function only when there is work', detail: 'pg_cron looks at the pgmq queues in SQL and calls graph-index or voice-index (pg_net, secret header checked against Vault) only when a job is waiting. github-sync runs every minute only while an event is open; otherwise you sync from the Diary. A daily job removes guest accounts older than 7 days.' },
    { id: 'queues', name: 'Queues', line: 'pgmq voice_jobs, graph_jobs', detail: 'Triggers enqueue work on insert; a failed Gemini call leaves the job to retry.' },
    { id: 'vector', name: 'Vector', line: 'pgvector 768-d embeddings, HNSW', detail: `Ask AI finds moments by meaning, across languages. ${s ? s.graph_nodes + ' topics in the graph.' : ''}` },
    { id: 'vault', name: 'Vault', line: 'Cron secret', detail: 'The secret Cron sends to Edge Functions is stored encrypted in Vault, never in code.' },
  ]
}

const JOURNEY: [string, string][] = [
  ['Record', 'You hold the mic in the Moment sheet'],
  ['Storage', 'Uploaded to a private bucket under your id'],
  ['Queue', 'A trigger puts a job in pgmq voice_jobs'],
  ['Cron', 'Every 15 s pg_cron wakes the worker'],
  ['Edge Function', 'voice-index reads the queue'],
  ['Gemini', 'Transcript + 768-d embedding saved on the moment'],
  ['Ask AI finds it', 'match_moments searches by meaning'],
]

function SupabaseView({ stats }: { stats: Stats | null }) {
  const list = products(stats)
  const [open, setOpen] = useState<string | null>(null)
  return (
    <>
      <div className="card">
        <h3>What's running on Supabase</h3>
        <ul className="prods">
          {list.map(p => (
            <li key={p.id}><i className="live-dot" /><span><b>{p.name}</b><small className="muted">{p.line}</small></span></li>
          ))}
        </ul>
      </div>
      <div className="card">
        <h3>Life of a voice note</h3>
        <ol className="journey">
          {JOURNEY.map(([t, d], i) => (
            <li key={t}><span className="step grad">{i + 1}</span><span><b>{t}</b><small className="muted">{d}</small></span></li>
          ))}
        </ol>
      </div>
      <div className="card">
        <h3>Tap a product</h3>
        <div className="grid">
          {list.map(p => (
            <button key={p.id} className={'gtile' + (open === p.id ? ' on' : '')}
              onClick={() => { setOpen(open === p.id ? null : p.id); track('live_product', { p: p.id }) }}>{p.name}</button>
          ))}
        </div>
        {open && <p className="detail">{list.find(p => p.id === open)?.detail}</p>}
      </div>
    </>
  )
}
