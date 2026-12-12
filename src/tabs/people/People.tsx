import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { useSession } from '../../lib/session'
import { isSample, SAMPLE_PEOPLE } from '../../lib/sample'
import { supabase, track } from '../../lib/supabase'
import { Icon } from '../../ui/Icon'
import Connections from '../graph/Connections'
import { Face } from './PixelFace'
import './people.css'

type Mini = { id: string; display_name: string | null; avatar_url: string | null; github_login?: string | null; face_seed: string | null; linkedin_url?: string | null }
type Here = { id: string; name: string; face_seed: string | null; avatar_url: string | null; holding: boolean }
type Met = { other_id: string; how: 'badge' | 'hold' | 'repo'; at: string; p: Mini | null }
type Sponsor = { id: number; name: string; perk: string; url: string | null }

const nameOf = (p: { display_name?: string | null; github_login?: string | null } | null) =>
  p?.display_name || (p?.github_login ? '@' + p.github_login : 'a guest')

/** Draws a QR in a red→pink gradient on white; the center is left for an icon (level H). */
async function drawQR(canvas: HTMLCanvasElement, text: string, from: string, to: string) {
  await QRCode.toCanvas(canvas, text, { errorCorrectionLevel: 'H', margin: 1, width: 440, color: { dark: '#000000ff', light: '#00000000' } })
  const ctx = canvas.getContext('2d')!
  const w = canvas.width
  const g = ctx.createLinearGradient(0, 0, w, w)
  g.addColorStop(0, from); g.addColorStop(1, to)
  ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = g; ctx.fillRect(0, 0, w, w)
  ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, w)
  ctx.globalCompositeOperation = 'source-over'
  canvas.style.width = ''; canvas.style.height = '' // QRCode.toCanvas sets inline size; CSS decides
}

/** Guests on the phone and the Sample night: no badges, rooms or graph (those need the server). */
function PeopleOffline() {
  const { user, isLocal, event, keepWithGitHub } = useSession()
  const sample = isSample(event)
  return (
    <section className="tab pp-people">
      <div className="card">
        <h3>Meet people</h3>
        <p className="muted">{isLocal
          ? 'Meet badges, Hold together and the people graph run on Supabase, so they need GitHub. Your guest diary stays on this phone until you keep it.'
          : 'The Sample night has sample people only. Check in to a real event to scan badges and hold together.'}</p>
        {isLocal
          ? <button className="btn dark" onClick={keepWithGitHub}><Icon name="github" size={18} />Keep with GitHub</button>
          : <button className="btn ghost" onClick={() => window.dispatchEvent(new Event('diary:events'))}>Choose an event</button>}
      </div>
      {sample && (
        <div className="card">
          <h3>People at the Sample night <span className="muted">(sample)</span></h3>
          <ul className="pp-met">
            {SAMPLE_PEOPLE.map(p => (
              <li key={p.id}><Face p={{ id: p.id, face_seed: p.face_seed }} size={40} /><div style={{ display: 'grid' }}><b>{p.name}</b><small className="muted">Building with Realtime</small></div></li>
            ))}
          </ul>
        </div>
      )}
      {user && <MetList userId={user.id} />}
      {user && <Sponsors />}
    </section>
  )
}

export default function People() {
  const { isLocal, event } = useSession()
  if (isLocal || isSample(event)) return <PeopleOffline />
  return <PeopleLive />
}

function PeopleLive() {
  const { user, profile, event, refreshProfile } = useSession()
  const [view, setView] = useState<'badge' | 'linkedin'>('badge')
  const [toast, setToast] = useState('')
  const [scan, setScan] = useState(false)
  const toastT = useRef<number>(0)
  const say = useCallback((t: string) => {
    setToast(t); clearTimeout(toastT.current); toastT.current = window.setTimeout(() => setToast(''), 4000)
  }, [])

  const redeem = useCallback(async (raw: string) => {
    const m = raw.match(/[?&]meet=([A-Za-z0-9]+)/)
    const code = (m ? m[1] : raw).trim()
    if (!code) return false
    const { data, error } = await supabase.rpc('redeem_badge', { p_code: code })
    if (error) { say(error.message); return false }
    say('You met ' + nameOf(data as Mini))
    track('badge_redeem')
    return true
  }, [say])

  // ?meet=<code> when People mounts
  useEffect(() => {
    if (!user) return
    const u = new URL(location.href)
    const code = u.searchParams.get('meet')
    if (!code) return
    u.searchParams.delete('meet'); history.replaceState(null, '', u)
    redeem(code)
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="tab pp-people">
      <div className="card pp-me">
        <div className="pp-me-row">
          <Face p={profile ?? (user ? { id: user.id } : null)} size={56} />
          <div className="pp-me-name">
            <b>{profile?.display_name || (profile?.github_login ? '@' + profile.github_login : 'Guest diary')}</b>
            <small className="muted">{event ? event.name : 'No event yet'}</small>
          </div>
        </div>
        <div className="pp-seg" role="tablist">
          <button className={view === 'badge' ? 'on' : ''} onClick={() => setView('badge')}>Meet badge</button>
          <button className={view === 'linkedin' ? 'on' : ''} onClick={() => setView('linkedin')}>LinkedIn</button>
        </div>
        {view === 'badge'
          ? <Badge eventId={event?.id ?? null} onScan={() => setScan(true)} />
          : <LinkedIn url={profile?.linkedin_url ?? null} userId={user?.id ?? ''} saved={refreshProfile} say={say} />}
      </div>

      {event
        ? <Hold eventId={event.id} me={{ id: user?.id ?? '', name: profile?.display_name || profile?.github_login || 'Guest', face_seed: profile?.face_seed ?? null, avatar_url: profile?.avatar_url ?? null }} say={say} />
        : <div className="card"><h3>Hold together</h3><p className="muted">Check in to an event to see who is here.</p>
            <button className="btn ghost" onClick={() => window.dispatchEvent(new Event('diary:events'))}>Check in</button></div>}

      <MetList userId={user?.id ?? ''} />
      <Connections />
      <Sponsors />

      {scan && <Scanner onClose={() => setScan(false)} redeem={redeem} />}
      {toast && <div className="pp-ptoast" role="status">{toast}</div>}
    </section>
  )
}

function Badge({ eventId, onScan }: { eventId: string | null; onScan: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const [left, setLeft] = useState(30)
  const [err, setErr] = useState('')
  useEffect(() => {
    let alive = true
    let n = 30
    const fresh = async () => {
      const { data, error } = await supabase.rpc('new_badge_code', { p_event: eventId })
      if (!alive) return
      if (error || !data) { setErr(error?.message ?? 'No code'); return }
      setErr('')
      if (cv.current) await drawQR(cv.current, `${location.origin}/?meet=${data}`, '#ef4444', '#ec4899')
    }
    fresh()
    const t = setInterval(() => {
      n -= 1
      if (n <= 0) { n = 30; fresh() }
      setLeft(n)
    }, 1000)
    return () => { alive = false; clearInterval(t) }
  }, [eventId])
  return (
    <div className="pp-qrwrap">
      <div className="pp-qrframe">
        <canvas ref={cv} className="pp-qr" />
        <span className="pp-qrmid pp-badge"><Icon name="people" size={26} /></span>
      </div>
      <b>Scan to meet me</b>
      <small className="muted">New code in {left} s · works once</small>
      {err && <p className="err">{err}</p>}
      <button className="btn ghost" onClick={onScan}><Icon name="live" size={20} />Scan a badge</button>
    </div>
  )
}

function LinkedIn({ url, userId, saved, say }: { url: string | null; userId: string; saved: () => Promise<void>; say: (t: string) => void }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const [edit, setEdit] = useState(!url)
  const [val, setVal] = useState(url ?? '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (url && !edit && cv.current) drawQR(cv.current, url, '#ef4444', '#ec4899') }, [url, edit])
  const save = async () => {
    let v = val.trim()
    if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v
    if (!/^https:\/\/([a-z0-9-]+\.)?linkedin\.com\/.+/i.test(v)) { setErr('Use a linkedin.com link, like linkedin.com/in/your-name'); return }
    setBusy(true); setErr('')
    const { error } = await supabase.from('profiles').update({ linkedin_url: v }).eq('id', userId)
    setBusy(false)
    if (error) { setErr(error.message); return }
    await saved(); setEdit(false); say('LinkedIn link saved'); track('linkedin_save')
  }
  return (
    <div className="pp-qrwrap">
      {url && !edit ? (
        <>
          <div className="pp-qrframe">
            <canvas ref={cv} className="pp-qr" />
            <span className="pp-qrmid pp-in">in</span>
          </div>
          <b>Scan for my LinkedIn</b>
          <button className="btn ghost" onClick={() => { setVal(url); setEdit(true) }}>Change link</button>
        </>
      ) : (
        <>
          <label className="pp-lbl" htmlFor="li">Add your LinkedIn link</label>
          <input id="li" className="pp-pin" inputMode="url" placeholder="linkedin.com/in/your-name" value={val}
            onChange={e => setVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()} />
          {err && <p className="err">{err}</p>}
          <button className="btn grad" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save link'}</button>
          {url && <button className="btn ghost" onClick={() => setEdit(false)}>Cancel</button>}
        </>
      )}
      <small className="muted">We keep only the link you type. Nothing is read from LinkedIn.</small>
    </div>
  )
}

type BD = { detect: (s: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
function Scanner({ onClose, redeem }: { onClose: () => void; redeem: (c: string) => Promise<boolean> }) {
  const vid = useRef<HTMLVideoElement>(null)
  const [cam, setCam] = useState('BarcodeDetector' in window)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!cam) return
    let stream: MediaStream | null = null
    let alive = true
    let done = false
    ;(async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (!alive || !vid.current) return
        vid.current.srcObject = stream; await vid.current.play()
        const det: BD = new (window as unknown as { BarcodeDetector: new (o: object) => BD }).BarcodeDetector({ formats: ['qr_code'] })
        const loop = async () => {
          if (!alive || done || !vid.current) return
          try {
            const r = await det.detect(vid.current)
            const hit = r.find(x => /meet=/.test(x.rawValue))
            if (hit) { done = true; if (await redeem(hit.rawValue)) { onClose(); return } setTimeout(() => { done = false; loop() }, 1500); return }
          } catch { /* frame not ready */ }
          setTimeout(loop, 300)
        }
        loop()
      } catch { if (alive) setCam(false) }
    })()
    return () => { alive = false; stream?.getTracks().forEach(t => t.stop()) }
  }, [cam]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = async () => { setBusy(true); const ok = await redeem(code); setBusy(false); if (ok) onClose() }
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h2>Scan a badge</h2>
        {cam
          ? <video ref={vid} className="pp-scanvid" playsInline muted />
          : <p className="muted">No camera scanner here. Type the code under their QR, or open their QR with your phone camera.</p>}
        <input className="pp-pin" placeholder="Badge code, e.g. 3FA9C21B" value={code} autoCapitalize="characters"
          onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} />
        <button className="btn grad" onClick={go} disabled={busy || !code.trim()}>{busy ? 'Checking…' : 'Meet'}</button>
        <button className="btn ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

// A room channel being removed must be gone before the next mount joins the same topic.
let leaving: Promise<unknown> = Promise.resolve()

function Hold({ eventId, me, say }: { eventId: string; me: Omit<Here, 'holding'>; say: (t: string) => void }) {
  const [here, setHere] = useState<Here[]>([])
  const [holding, setHolding] = useState(false)
  const ch = useRef<RealtimeChannel | null>(null)
  const joined = useRef(false)
  const meRef = useRef(me); meRef.current = me
  const sayRef = useRef(say); sayRef.current = say
  const paired = useRef(new Set<string>())
  const pending = useRef(new Set<string>())

  useEffect(() => {
    if (!me.id) return
    let alive = true
    let c: RealtimeChannel | null = null
    ;(async () => {
      await leaving
      await supabase.realtime.setAuth()
      if (!alive) return
      c = supabase.channel('room:' + eventId, { config: { private: true, presence: { key: me.id } } })
      // the side whose hold_pair returned true tells the other side (a repeat pair adds no new connection row)
      c.on('broadcast', { event: 'hold_ok' }, ({ payload }) => {
        const p = payload as { to: string; from: string; name: string }
        if (p.to !== meRef.current.id || paired.current.has(p.from)) return
        paired.current.add(p.from); sayRef.current('Connected with ' + p.name)
      })
      c.on('presence', { event: 'sync' }, () => {
        const st = c!.presenceState<Here>()
        const list = Object.values(st).map(v => v[v.length - 1]).filter(Boolean)
        setHere(list)
      })
      c.subscribe(async s => {
        if (s === 'SUBSCRIBED') { joined.current = true; await c!.track({ ...meRef.current, holding: false }) }
      })
      ch.current = c
    })()
    return () => { alive = false; joined.current = false; ch.current = null; if (c) leaving = supabase.removeChannel(c) }
  }, [eventId, me.id])

  // update presence when holding changes
  useEffect(() => {
    if (ch.current && joined.current) ch.current.track({ ...meRef.current, holding })
  }, [holding])

  // while holding: pair with every other holder (retry each second; server needs both sides within 20 s)
  useEffect(() => {
    if (!holding) return
    const tryPair = () => {
      for (const o of here) {
        if (o.id === me.id || !o.holding || paired.current.has(o.id) || pending.current.has(o.id)) continue
        pending.current.add(o.id)
        supabase.rpc('hold_pair', { p_other: o.id, p_event: eventId }).then(({ data }) => {
          pending.current.delete(o.id)
          if (data === true) { paired.current.add(o.id); say('Connected with ' + o.name); track('hold_pair'); ch.current?.send({ type: 'broadcast', event: 'hold_ok', payload: { to: o.id, from: me.id, name: meRef.current.name } }) }
        })
      }
    }
    tryPair()
    const t = setInterval(tryPair, 1000)
    return () => clearInterval(t)
  }, [holding, here, me.id, eventId, say])

  // a pair made by the other side shows up as a connection row: toast it too
  useEffect(() => {
    if (!me.id) return
    const c = supabase.channel('hold-conn-' + me.id)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'connections', filter: 'user_id=eq.' + me.id }, p => {
        const r = p.new as { other_id: string; how: string }
        if ((r.how !== 'hold' && r.how !== 'repo') || paired.current.has(r.other_id)) return
        paired.current.add(r.other_id)
        const o = here.find(h => h.id === r.other_id)
        say((r.how === 'repo' ? 'Same repo: connected with ' : 'Connected with ') + (o?.name ?? 'someone'))
      }).subscribe()
    return () => { supabase.removeChannel(c) }
  }, [me.id, here, say])

  const others = here.filter(h => h.id !== me.id)
  const holdingOthers = others.filter(h => h.holding).length
  const stop = () => setHolding(false)
  // never leave a stale "holding" in presence: auto-release after 8 s, and when the page is hidden
  useEffect(() => {
    if (!holding) return
    const t = setTimeout(stop, 8000)
    document.addEventListener('visibilitychange', stop)
    return () => { clearTimeout(t); document.removeEventListener('visibilitychange', stop) }
  }, [holding])
  return (
    <div className="card pp-hold">
      <h3>Hold together</h3>
      <p className="muted">Both press and hold at the same time to connect.</p>
      <button className={'pp-holdbtn' + (holding ? ' on' : '')}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); setHolding(true); track('hold_press') }}
        onPointerUp={stop} onPointerCancel={stop} onContextMenu={e => e.preventDefault()}>
        <span className="pp-ring" />
        <Icon name="people" size={30} />
        <b>{holding ? (holdingOthers ? 'Connecting…' : 'Holding… waiting for them') : 'Hold together'}</b>
      </button>
      <div className="pp-herenow">
        <span className="muted">Here now: {here.length || 1}</span>
        <div className="pp-faces">
          {here.slice(0, 12).map(h => (
            <span key={h.id} className={'pp-hf' + (h.holding ? ' pp-holding' : '')} title={h.name}><Face p={h} size={30} /></span>
          ))}
        </div>
      </div>
    </div>
  )
}

function MetList({ userId }: { userId: string }) {
  const [met, setMet] = useState<Met[] | null>(null)
  const load = useCallback(async () => {
    if (!userId) return
    const { data } = await supabase.from('connections').select('*').eq('user_id', userId)
    const rows = (data ?? []) as { other_id: string; how: 'badge' | 'hold' | 'repo'; created_at?: string }[]
    const ids = [...new Set(rows.map(r => r.other_id))]
    const { data: ps } = ids.length
      ? await supabase.from('profiles').select('id, display_name, avatar_url, github_login, face_seed, linkedin_url').in('id', ids)
      : { data: [] as Mini[] }
    const byId = new Map((ps as Mini[] ?? []).map(p => [p.id, p]))
    setMet(rows.map(r => ({ other_id: r.other_id, how: r.how, at: r.created_at ?? '', p: byId.get(r.other_id) ?? null }))
      .sort((a, b) => b.at.localeCompare(a.at)))
  }, [userId])
  useEffect(() => {
    if (!userId) return
    load()
    const c = supabase.channel('met-' + userId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'connections', filter: 'user_id=eq.' + userId }, () => load())
      .subscribe()
    return () => { supabase.removeChannel(c) }
  }, [userId, load])
  return (
    <div className="card">
      <h3>People I met {met && met.length > 0 && <span className="muted">({met.length})</span>}</h3>
      {met === null ? <p className="muted">Loading…</p>
        : met.length === 0 ? <p className="muted">Nobody yet. Scan a badge or hold together.</p>
        : <ul className="pp-met">
            {met.map(m => (
              <li key={m.other_id + m.how + m.at}>
                <Face p={m.p ?? { id: m.other_id }} size={36} />
                <span className="pp-mn"><b>{m.p?.display_name || (m.p?.github_login ? '@' + m.p.github_login : 'Guest')}</b>
                  <small className="muted">{m.how === 'hold' ? 'Held together' : m.how === 'repo' ? 'Same repo' : 'Badge'}{m.at ? ' · ' + new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}</small></span>
                {m.p?.linkedin_url && <a className="pp-inl" href={m.p.linkedin_url} target="_blank" rel="noreferrer" aria-label="LinkedIn">in</a>}
              </li>
            ))}
          </ul>}
    </div>
  )
}

function Sponsors() {
  const [list, setList] = useState<Sponsor[]>([])
  useEffect(() => { supabase.from('sponsors').select('*').order('sort').then(({ data }) => setList((data ?? []) as Sponsor[])) }, [])
  if (!list.length) return null
  return (
    <div className="card">
      <h3>Sponsors and perks</h3>
      <ul className="pp-spons">
        {list.map(s => (
          <li key={s.id}>
            <b>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.name}</a> : s.name}</b>
            <small className="muted">{s.perk}</small>
          </li>
        ))}
      </ul>
    </div>
  )
}
