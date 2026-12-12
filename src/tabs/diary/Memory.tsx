// Memory card: gated until the last 10 min of the event; calls make-memory, shows a full-screen story + PNG.
import { useEffect, useState } from 'react'
import { supabase, track, type EventRow, type Moment } from '../../lib/supabase'
import { isSample, localStory, SAMPLE_PEOPLE } from '../../lib/sample'
import type { LocalMoment } from '../../lib/local'
import { KIcon } from './kinds'

export type Story = {
  title: string; lines: string[]; counts: Record<string, number>
  top_moments: { kind: string; title: string; at: string }[]; built_with_claude: boolean
  event_name?: string; who?: string
}

/** `local`: guests on the phone and the Sample night make the story on the phone (no Edge Function). */
export default function MemoryCard({ event, userId, local }: { event: EventRow; userId: string; local?: Moment[] }) {
  const [now, setNow] = useState(Date.now())
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [story, setStory] = useState<Story | null>(null)
  const [saved, setSaved] = useState<Story | null>(null)

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])
  useEffect(() => {
    if (local) return
    supabase.from('memories').select('story').eq('user_id', userId).eq('event_id', event.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => setSaved((data?.story as Story) ?? null))
  }, [userId, event.id])

  const end = new Date(event.ends_at).getTime()
  const bright = !!local || now >= end - 10 * 60 * 1000
  const left = Math.max(0, Math.round((end - 10 * 60 * 1000 - now) / 60000))

  const make = async () => {
    setAsk(false)
    if (local) {
      const s = localStory(local, event.name, isSample(event) ? SAMPLE_PEOPLE.length : 0)
      track('memory_make', { local: true }); setStory(s); setSaved(s); return
    }
    setBusy(true); setErr('')
    const { data, error } = await supabase.functions.invoke('make-memory', { body: { event_id: event.id } })
    setBusy(false)
    if (error || !data?.story) { setErr((data?.error as string) || error?.message || 'Could not make it'); return }
    track('memory_make', { early: !bright, claude: !!data.story.built_with_claude })
    setStory(data.story); setSaved(data.story)
  }

  return (
    <>
      <div className={'card memcard' + (bright ? ' bright grad' : ' quiet')}>
        <div className="memtext">
          <b>Your memory of tonight</b>
          <p>{bright ? 'The night is wrapping up. Turn it into a story you can share.'
            : `Opens in the last 10 minutes${left ? ` · about ${fmtMin(left)} to go` : ''}.`}</p>
        </div>
        <div className="memacts">
          {saved && <button className="btn sm ghost" onClick={() => setStory(saved)}>Open</button>}
          <button className={'btn sm ' + (bright ? 'light' : 'ghost')} disabled={busy}
            onClick={() => (bright ? make() : setAsk(true))}><KIcon name="sparkle" size={16} />{busy ? 'Making…' : saved ? 'Remake' : 'Make it'}</button>
        </div>
        {err && <p className="err">{err}</p>}
      </div>

      {ask && (
        <div className="sheet-back" onClick={() => setAsk(false)}>
          <div className="sheet" role="dialog" onClick={e => e.stopPropagation()}>
            <div className="sheet-grip" />
            <h2>The event hasn't ended yet</h2>
            <p className="muted">Your memory is best made in the last 10 minutes, when the whole night is in. You can make one now and remake it later.</p>
            <button className="btn ghost" onClick={() => setAsk(false)}>Not yet</button>
            <button className="btn grad" onClick={make}>Make it now</button>
          </div>
        </div>
      )}

      {story && <StoryView story={story} event={event} userId={userId} local={local} onClose={() => setStory(null)} />}
    </>
  )
}

const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`)

function usePhotos(userId: string, eventId: string, local?: Moment[]) {
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    if (local) {
      const ph = (local as LocalMoment[]).filter(m => m.kind === 'photo').slice(0, 4)
      const u = ph.map(m => (m.blob ? URL.createObjectURL(m.blob) : m.media_path ?? '')).filter(Boolean)
      setUrls(u)
      return () => u.forEach(x => x.startsWith('blob:') && URL.revokeObjectURL(x))
    }
    let dead = false
    ;(async () => {
      const { data } = await supabase.from('moments').select('media_path').eq('user_id', userId).eq('event_id', eventId)
        .eq('kind', 'photo').not('media_path', 'is', null).order('created_at', { ascending: false }).limit(4)
      const paths = (data ?? []).map(d => d.media_path as string)
      if (!paths.length) return
      const { data: signed } = await supabase.storage.from('photos').createSignedUrls(paths, 3600)
      if (!dead) setUrls((signed ?? []).map(x => x.signedUrl).filter(Boolean) as string[])
    })()
    return () => { dead = true }
  }, [userId, eventId, local])
  return urls
}

const STEPS = ['The start', 'What I built', 'The moment', 'How it ended']
const dateLabel = (e: EventRow) => new Date(e.starts_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' })

function StoryView({ story, event, userId, local, onClose }: { story: Story; event: EventRow; userId: string; local?: Moment[]; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const photos = usePhotos(userId, event.id, local)
  const share = async () => {
    setBusy(true)
    try {
      const blob = await drawPng(story, photos, dateLabel(event))
      const file = new File([blob], 'hackathon-memory.png', { type: 'image/png' })
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: story.title }).catch(() => {})
        track('memory_share', { how: 'share' })
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(a.href), 2000)
        track('memory_share', { how: 'download' })
      }
    } finally { setBusy(false) }
  }
  const c = story.counts
  const tiles: [string, number][] = [['commits', c.commits ?? 0], ['photos', c.photos ?? 0], ['voice notes', c.voice ?? 0], ['people met', c.people ?? 0]]
  const shipped = story.top_moments.filter(m => m.kind === 'milestone' || m.kind === 'commit')
  return (
    <div className="mem grad" role="dialog" aria-label="Your memory">
      <div className="mem-glow" />
      <button className="mem-x" onClick={onClose} aria-label="Close">✕</button>
      <div className="mem-in">
        <div className="mem-top mem-a" style={{ ['--d' as string]: '0ms' }}>
          <span className="mem-chip">{story.event_name ?? event.name} · {dateLabel(event)}</span>
          {story.who && <span className="mem-who">{story.who}</span>}
        </div>
        <h1 className="mem-title mem-a" style={{ ['--d' as string]: '80ms' }}>{story.title}</h1>

        {photos.length > 0 && (
          <div className={'mem-photos mem-a n' + photos.length} style={{ ['--d' as string]: '160ms' }}>
            {photos.map((u, i) => <img key={i} src={u} alt="" />)}
          </div>
        )}

        <div className="mem-tiles mem-a" style={{ ['--d' as string]: '240ms' }}>
          {tiles.map(([k, v]) => <div key={k}><b>{v}</b><span>{k}</span></div>)}
        </div>

        <ol className="mem-story mem-a" style={{ ['--d' as string]: '320ms' }}>
          {story.lines.map((l, i) => <li key={i}>{story.built_with_claude && STEPS[i] && <small>{STEPS[i]}</small>}<p>{l}</p></li>)}
        </ol>

        {shipped.length > 0 && (
          <div className="mem-ship mem-a" style={{ ['--d' as string]: '400ms' }}>
            <h3>Shipped tonight</h3>
            <ul>{shipped.map((m, i) => <li key={i}><span className="mem-check">✓</span>{m.title}</li>)}</ul>
          </div>
        )}

        <div className="mem-foot mem-a" style={{ ['--d' as string]: '480ms' }}>
          {story.built_with_claude && <span className="mem-badge">✦ Story by Claude</span>}
          <span>rbee-supabase.vercel.app</span>
        </div>
        <button className="btn light mem-share" disabled={busy} onClick={share}><KIcon name="share" size={18} />{busy ? 'Drawing…' : 'Save or share'}</button>
      </div>
    </div>
  )
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous'
    im.onload = () => res(im); im.onerror = () => res(null); im.src = src
    setTimeout(() => res(null), 6000)
  })
}
function cover(g: CanvasRenderingContext2D, im: HTMLImageElement, x: number, y: number, w: number, h: number, r: number) {
  const s = Math.max(w / im.width, h / im.height), sw = w / s, sh = h / s
  g.save(); g.beginPath(); g.roundRect(x, y, w, h, r); g.clip()
  g.drawImage(im, (im.width - sw) / 2, (im.height - sh) / 2, sw, sh, x, y, w, h); g.restore()
}

/** Draw the memory as a 1080x1920 story PNG in the same look as the screen. */
async function drawPng(s: Story, photos: string[], date: string): Promise<Blob> {
  const W = 1080, H = 1920, P = 80
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  const css = getComputedStyle(document.documentElement)
  const a1 = css.getPropertyValue('--a1').trim() || '#0e7490', a2 = css.getPropertyValue('--a2').trim() || '#9333ea'
  const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, a1); gr.addColorStop(1, a2)
  g.fillStyle = gr; g.fillRect(0, 0, W, H)
  const glow = g.createRadialGradient(W * .8, H * .1, 0, W * .8, H * .1, 700); glow.addColorStop(0, 'rgba(255,255,255,.28)'); glow.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = glow; g.fillRect(0, 0, W, H)
  const font = 'system-ui, -apple-system, "Segoe UI", sans-serif'
  let y = 120
  // chip
  g.font = `600 30px ${font}`
  const chip = `${s.event_name ?? 'Hackathon Diary'} · ${date}`
  const cw = g.measureText(chip).width + 48
  g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.roundRect(P, y, cw, 60, 30); g.fill()
  g.fillStyle = '#fff'; g.fillText(chip, P + 24, y + 41)
  if (s.who) { g.font = `600 30px ${font}`; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText(s.who, P, y + 120) }
  y += 220
  g.fillStyle = '#fff'; g.font = `800 84px ${font}`
  y = wrap(g, s.title, P, y, W - 2 * P, 92) + 20
  // photos
  const ims = (await Promise.all(photos.slice(0, 3).map(loadImg))).filter(Boolean) as HTMLImageElement[]
  if (ims.length) {
    const gap = 16, ph = 380, pw = (W - 2 * P - gap * (ims.length - 1)) / ims.length
    ims.forEach((im, i) => cover(g, im, P + i * (pw + gap), y, pw, ph, 28))
    y += ph + 40
  }
  // tiles
  const tiles: [string, number][] = [['commits', s.counts.commits ?? 0], ['photos', s.counts.photos ?? 0], ['voice notes', s.counts.voice ?? 0], ['people met', s.counts.people ?? 0]]
  const tg = 16, tw = (W - 2 * P - tg * 3) / 4
  tiles.forEach(([k, v], i) => {
    const tx = P + i * (tw + tg)
    g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.roundRect(tx, y, tw, 170, 28); g.fill()
    g.fillStyle = '#fff'; g.font = `800 72px ${font}`; g.fillText(String(v), tx + 24, y + 92)
    g.fillStyle = 'rgba(255,255,255,.85)'; g.font = `600 26px ${font}`; g.fillText(k, tx + 24, y + 140)
  })
  y += 220
  // story card
  const cardY = y
  g.font = `400 36px ${font}`
  let ty = cardY + 70
  const lines = s.lines.slice(0, 4)
  // measure height first
  const meas = (t: string) => { let n = 1, line = ''; for (const w of t.split(/\s+/)) { const tt = line ? line + ' ' + w : w; if (g.measureText(tt).width > W - 2 * P - 120 && line) { n++; line = w } else line = tt } return n }
  const ch = 60 + lines.reduce((h, l) => h + (s.built_with_claude ? 44 : 0) + meas(l) * 48 + 24, 0)
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(P, cardY, W - 2 * P, ch, 36); g.fill()
  lines.forEach((l, i) => {
    if (s.built_with_claude) { g.fillStyle = a2; g.font = `700 24px ${font}`; g.fillText((STEPS[i] ?? '').toUpperCase(), P + 60, ty); ty += 44 }
    g.fillStyle = '#121626'; g.font = `400 36px ${font}`; ty = wrap(g, l, P + 60, ty, W - 2 * P - 120, 48) + 24
  })
  y = cardY + ch + 50
  // shipped
  const shipped = s.top_moments.filter(m => m.kind === 'milestone' || m.kind === 'commit').slice(0, 5)
  if (shipped.length && y < H - 300) {
    g.fillStyle = '#fff'; g.font = `700 34px ${font}`; g.fillText('Shipped tonight', P, y); y += 56
    g.font = `500 32px ${font}`
    for (const m of shipped) { if (y > H - 180) break; g.fillText('✓  ' + m.title, P, y); y += 50 }
  }
  g.fillStyle = 'rgba(255,255,255,.9)'; g.font = `600 28px ${font}`
  g.fillText((s.built_with_claude ? '✦ Story by Claude  ·  ' : '') + 'Hackathon Diary  ·  rbee-supabase.vercel.app', P, H - 80)
  try {
    return await new Promise((res, rej) => cv.toBlob(b => (b ? res(b) : rej(new Error('blob'))), 'image/png'))
  } catch {
    // photos blocked by CORS taint: redraw without them
    return drawPng(s, [], date)
  }
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  let line = ''
  for (const w of text.split(/\s+/)) {
    const t = line ? line + ' ' + w : w
    if (g.measureText(t).width > max && line) { g.fillText(line, x, y); y += lh; line = w } else line = t
  }
  if (line) { g.fillText(line, x, y); y += lh }
  return y
}
