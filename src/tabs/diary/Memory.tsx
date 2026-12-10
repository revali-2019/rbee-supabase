// Memory card: gated until the last 10 min of the event; calls make-memory, shows a full-screen story + PNG.
import { useEffect, useState } from 'react'
import { supabase, track, type EventRow } from '../../lib/supabase'
import { KIcon } from './kinds'

export type Story = {
  title: string; lines: string[]; counts: Record<string, number>
  top_moments: { kind: string; title: string; at: string }[]; built_with_claude: boolean
  event_name?: string; who?: string
}

export default function MemoryCard({ event, userId }: { event: EventRow; userId: string }) {
  const [now, setNow] = useState(Date.now())
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [story, setStory] = useState<Story | null>(null)
  const [saved, setSaved] = useState<Story | null>(null)

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t) }, [])
  useEffect(() => {
    supabase.from('memories').select('story').eq('user_id', userId).eq('event_id', event.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => setSaved((data?.story as Story) ?? null))
  }, [userId, event.id])

  const end = new Date(event.ends_at).getTime()
  const bright = now >= end - 10 * 60 * 1000
  const left = Math.max(0, Math.round((end - 10 * 60 * 1000 - now) / 60000))

  const make = async () => {
    setAsk(false); setBusy(true); setErr('')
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

      {story && <StoryView story={story} onClose={() => setStory(null)} />}
    </>
  )
}

const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`)

function StoryView({ story, onClose }: { story: Story; onClose: () => void }) {
  const [busy, setBusy] = useState(false)
  const share = async () => {
    setBusy(true)
    try {
      const blob = await drawPng(story)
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
  return (
    <div className="storyfull grad" role="dialog">
      <button className="storyx" onClick={onClose} aria-label="Close">✕</button>
      <div className="storycard">
        <small className="muted">{story.event_name ?? 'Hackathon Diary'}</small>
        <h1>{story.title}</h1>
        {story.lines.map((l, i) => <p key={i}>{l}</p>)}
        <div className="storycounts">
          {(['moments', 'commits', 'photos', 'people'] as const).map(k => (
            <span key={k}><b>{c[k] ?? 0}</b>{k}</span>
          ))}
        </div>
        {story.top_moments.length > 0 && (
          <ul className="storytop">
            {story.top_moments.map((m, i) => <li key={i}><KIcon name={m.kind} size={16} /><span>{m.title}</span></li>)}
          </ul>
        )}
        <small className="muted">{story.built_with_claude ? 'Story written with Claude · ' : ''}Hackathon Diary</small>
      </div>
      <button className="btn light storyshare" disabled={busy} onClick={share}><KIcon name="share" size={18} />{busy ? 'Drawing…' : 'Save or share PNG'}</button>
    </div>
  )
}

/** Draw the story as a 1080x1350 PNG: light card on the app gradient. */
async function drawPng(s: Story): Promise<Blob> {
  const W = 1080, H = 1350
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const g = cv.getContext('2d')!
  const css = getComputedStyle(document.documentElement)
  const a1 = css.getPropertyValue('--a1').trim() || '#0e7490', a2 = css.getPropertyValue('--a2').trim() || '#9333ea'
  const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, a1); gr.addColorStop(1, a2)
  g.fillStyle = gr; g.fillRect(0, 0, W, H)
  const x = 80, y = 100, w = W - 160, h = H - 200
  g.fillStyle = '#ffffff'; g.beginPath(); g.roundRect(x, y, w, h, 48); g.fill()
  const font = 'system-ui, -apple-system, "Segoe UI", sans-serif'
  let cy = y + 110
  g.fillStyle = '#5b6382'; g.font = `600 34px ${font}`; g.fillText(s.event_name ?? 'Hackathon Diary', x + 70, cy)
  cy += 90; g.fillStyle = '#121626'; g.font = `800 64px ${font}`
  cy = wrap(g, s.title, x + 70, cy, w - 140, 76)
  cy += 30; g.font = `400 38px ${font}`; g.fillStyle = '#121626'
  for (const l of s.lines.slice(0, 5)) { cy = wrap(g, l, x + 70, cy, w - 140, 54) + 18 }
  // counts
  const ks = ['moments', 'commits', 'photos', 'people']
  const cw = (w - 140) / ks.length
  const by = Math.max(cy + 40, y + h - 300)
  ks.forEach((k, i) => {
    const tg = g.createLinearGradient(x + 70, 0, x + w - 70, 0); tg.addColorStop(0, a1); tg.addColorStop(1, a2)
    g.fillStyle = tg; g.font = `800 80px ${font}`; g.fillText(String(s.counts[k] ?? 0), x + 70 + i * cw, by + 70)
    g.fillStyle = '#5b6382'; g.font = `600 30px ${font}`; g.fillText(k, x + 70 + i * cw, by + 115)
  })
  g.fillStyle = '#5b6382'; g.font = `500 30px ${font}`
  g.fillText((s.built_with_claude ? 'Story written with Claude · ' : '') + 'Hackathon Diary', x + 70, y + h - 70)
  return new Promise(res => cv.toBlob(b => res(b!), 'image/png'))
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
