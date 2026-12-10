import { useCallback, useEffect, useState, type ReactElement } from 'react'
import { supabase, track } from '../../lib/supabase'
import { useSession } from '../../lib/session'
import { Icon } from '../../ui/Icon'
import './ask.css'

const LIVE = 'https://rbee-supabase.vercel.app'
const CHIPS = ['What did I build tonight?', 'When was I stuck?', 'Who did I meet?', 'Write my LinkedIn post', 'Find my voice note about the database']

type Clip = { id: string; kind: string; media_path: string | null; transcript: string | null; created_at?: string }
type AskRow = { id: string; question: string; answer: string; mode: 'basic' | 'claude'; clips: Clip[] | null; created_at: string }

export default function Ask() {
  const { user, event } = useSession()
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [asks, setAsks] = useState<AskRow[]>([])

  const load = useCallback(async () => {
    if (!user) return
    const { data } = await supabase.from('asks').select('id,question,answer,mode,clips,created_at')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(30)
    setAsks((data ?? []) as AskRow[])
  }, [user])
  useEffect(() => { load() }, [load])

  const ask = async (text = q) => {
    const question = text.trim()
    if (!question || busy) return
    setQ(question); setBusy(true); setErr('')
    track('ask', { chip: CHIPS.includes(question) })
    const { data, error } = await supabase.functions.invoke('ask-ai', { body: { question, event_id: event?.id ?? null } })
    setBusy(false)
    if (error) {
      let msg = error.message
      try { msg = (await (error as { context?: Response }).context?.json())?.error ?? msg } catch { /* keep */ }
      setErr(msg); return
    }
    setAsks(a => [data as AskRow, ...a]); setQ('')
  }

  return (
    <section className="tab ask">
      <div className="card ask-box">
        <h2>Ask AI about your night</h2>
        <p className="muted">Searches your notes, commits and voice notes by meaning, in any language.</p>
        <textarea rows={2} value={q} onChange={e => setQ(e.target.value)} placeholder="Ask anything about your night…"
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask() } }} />
        <div className="chips">
          {CHIPS.map(c => <button key={c} className="chip" onClick={() => ask(c)} disabled={busy}>{c}</button>)}
        </div>
        <button className="btn grad" onClick={() => ask()} disabled={busy || !q.trim()}>
          <Icon name="ask" size={20} />{busy ? 'Thinking…' : 'Ask'}
        </button>
        {err && <p className="err">{err}</p>}
      </div>
      {asks.map(a => <Answer key={a.id} a={a} />)}
    </section>
  )
}

function Answer({ a }: { a: AskRow }) {
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const voice = (a.clips ?? []).filter(c => c.kind === 'voice' && c.media_path)
  const text = `${a.answer}\n\n${LIVE}`
  const enc = encodeURIComponent(text)
  const share: [string, string][] = [
    ['LinkedIn', `https://www.linkedin.com/feed/?shareActive=true&text=${enc}`],
    ['X', `https://x.com/intent/post?text=${encodeURIComponent(a.answer.slice(0, 250) + '\n' + LIVE)}`],
    ['Bluesky', `https://bsky.app/intent/compose?text=${encodeURIComponent(a.answer.slice(0, 260) + '\n' + LIVE)}`],
  ]
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* ignore */ }
    track('ask_copy')
  }
  return (
    <article className="card answer">
      <p className="q">{a.question}</p>
      {a.mode === 'claude'
        ? <span className="who grad"><Icon name="ask" size={14} />Claude</span>
        : <span className="who-basic muted">Basic answer from your diary</span>}
      <p className="a">{a.answer}</p>
      {voice.length > 0 && (
        <div className="clips">
          <button className="fold" onClick={() => setOpen(o => !o)} aria-expanded={open}>
            Voice notes ({voice.length}) <Icon name="chevron" size={16} className={open ? 'up' : ''} />
          </button>
          {open && voice.map(c => <Clip key={c.id} c={c} />)}
        </div>
      )}
      <div className="share">
        <span className="post">Post</span>
        {share.map(([n, href]) => (
          <a key={n} className={'sh ' + n.toLowerCase()} href={href} target="_blank" rel="noreferrer" aria-label={'Post on ' + n}
            onClick={() => track('ask_share', { to: n })}>{SVG[n]}</a>
        ))}
        <button className="copy" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
      </div>
    </article>
  )
}

function Clip({ c }: { c: Clip }) {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    supabase.storage.from('voice').createSignedUrl(c.media_path!, 3600).then(({ data }) => setUrl(data?.signedUrl ?? null))
  }, [c.media_path])
  return (
    <div className="clip">
      {url ? <audio controls preload="none" src={url} /> : <p className="muted">Loading audio…</p>}
      {c.transcript && <p className="tr">{c.transcript}</p>}
    </div>
  )
}

const SVG: Record<string, ReactElement> = {
  LinkedIn: <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.5h4V21H3zM9.5 9.5h3.8v1.6h.1c.5-1 1.8-2 3.8-2 4 0 4.8 2.6 4.8 6V21h-4v-5.2c0-1.2 0-2.9-1.8-2.9s-2 1.4-2 2.8V21h-4z" /></svg>,
  X: <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.9 1.2h3.7l-8 9.2L24 22.8h-7.4l-5.8-7.6-6.6 7.6H.5l8.6-9.8L0 1.2h7.6l5.2 6.9 6.1-6.9zm-1.3 19.4h2L6.5 3.3H4.3l13.3 17.3z" /></svg>,
  Bluesky: <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M5.2 2.9C8 5 11 9.2 12 11.4c1-2.2 4-6.4 6.8-8.5 2-1.5 5.2-2.6 5.2 1 0 .7-.4 6-.7 6.8-.9 3-4 3.8-6.8 3.3 4.8.8 6 3.5 3.4 6.2-5 5.1-7.2-1.3-7.7-2.9l-.2-.6-.2.6c-.5 1.6-2.7 8-7.7 2.9-2.6-2.7-1.4-5.4 3.4-6.2-2.8.5-5.9-.3-6.8-3.3C.4 9.9 0 4.6 0 3.9c0-3.6 3.2-2.5 5.2-1z" /></svg>,
}
