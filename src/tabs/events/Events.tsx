// Events sheet, opened from the event pill in the header. Events slice owns it.
import { useEffect, useState } from 'react'
import { useSession } from '../../lib/session'
import { supabase, track, type EventRow } from '../../lib/supabase'
import './events.css'
import { isSample, sampleEvent, SAMPLE_CODE } from '../../lib/sample'
import { Icon } from '../../ui/Icon'

const fmtDay = (d: Date) => d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
function windowText(e: EventRow) {
  const s = new Date(e.starts_at), en = new Date(e.ends_at)
  return `${fmtDay(s)} · ${fmtTime(s)} – ${fmtTime(en)}`
}

export default function Events({ onClose }: { onClose: () => void }) {
  const { user, event, setEvent, checkIn, isLocal, keepWithGitHub } = useSession()
  const [events, setEvents] = useState<EventRow[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [mins, setMins] = useState(45)
  const [err, setErr] = useState<{ id: string; msg: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const load = async () => {
    if (isLocal) return // guests on the phone: only the Sample night, no server call
    const { data } = await supabase.from('events').select('*').order('starts_at', { ascending: false })
    setEvents((data ?? []) as EventRow[])
    // member counts: RLS only shows members of events you belong to
    const { data: mem } = await supabase.from('event_members').select('event_id')
    const c: Record<string, number> = {}
    for (const m of mem ?? []) c[m.event_id] = (c[m.event_id] ?? 0) + 1
    setCounts(c)
  }
  useEffect(() => { load() }, [event?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const now = Date.now()
  const nowList = events.filter(e => new Date(e.starts_at).getTime() <= now && new Date(e.ends_at).getTime() >= now)
  const coming = events.filter(e => new Date(e.starts_at).getTime() > now).reverse()
  const past = events.filter(e => new Date(e.ends_at).getTime() < now)

  const doCheckIn = async (c: string, id: string) => {
    setBusy(id); setErr(null)
    try { await checkIn(c.trim().toUpperCase()); setCode('') }
    catch (e) {
      const m = (e as Error).message || 'Could not check in'
      setErr({ id, msg: /open|close|window|hour/i.test(m) ? m + ' (check-in opens 2 h before start and closes 2 h after end)' : m })
    }
    setBusy(null)
  }

  const leave = async () => {
    if (!event) return
    if (isSample(event) || !user) { localStorage.setItem('diary.leftEvent', '1'); setEvent(null); return }
    setBusy('leave')
    localStorage.setItem('diary.leftEvent', '1')
    await supabase.from('event_members').delete().eq('event_id', event.id).eq('user_id', user.id)
    track('leave_event', { code: event.code })
    setEvent(null); setBusy(null)
  }

  const share = async () => {
    if (!event) return
    const url = `${location.origin}/?e=${event.code}`
    try { await navigator.clipboard.writeText(url) } catch { prompt('Copy this link', url) }
    setCopied(true); setTimeout(() => setCopied(false), 2000)
    track('share_checkin', { code: event.code })
  }

  const startClock = async () => {
    if (!event) return
    setBusy('clock'); setErr(null)
    const { data, error } = await supabase.rpc('start_clock', { p_event: event.id, p_minutes: mins })
    if (error) setErr({ id: 'clock', msg: error.message })
    else { setEvent(data as EventRow); track('start_clock', { code: event.code, mins }) }
    setBusy(null)
  }
  const stopClock = async () => {
    if (!event || !confirm('Stop the clock for everyone?')) return
    setBusy('clock'); setErr(null)
    const { data, error } = await supabase.rpc('stop_clock', { p_event: event.id })
    if (error) setErr({ id: 'clock', msg: error.message })
    else { setEvent(data as EventRow); track('stop_clock', { code: event.code }) }
    setBusy(null)
  }

  const isHost = !!event && !!user && event.host_id === user.id

  const row = (e: EventRow) => {
    const mine = event?.id === e.id
    return (
      <li key={e.id} className={'ev card' + (mine ? ' mine' : '')}>
        <div className="ev-main">
          <b>{e.name}</b>
          <span className="muted">{e.venue ? e.venue + ' · ' : ''}{windowText(e)}</span>
          {counts[e.id] != null && <span className="muted ev-n">{counts[e.id]} {counts[e.id] === 1 ? 'member' : 'members'}</span>}
        </div>
        {mine
          ? <span className="ev-here"><i />You're here</span>
          : <button className="btn ghost sm" disabled={busy === e.id} onClick={() => doCheckIn(e.code, e.id)}>{busy === e.id ? '…' : 'Check in'}</button>}
        {err?.id === e.id && <p className="err ev-err">{err.msg}</p>}
      </li>
    )
  }
  const group = (label: string, list: EventRow[]) => list.length > 0 && (
    <section className="ev-group"><h3>{label}</h3><ul>{list.map(row)}</ul></section>
  )

  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        <h2>Events</h2>

        {event && (
          <div className="card ev-cur">
            <span className="muted">Checked in to</span>
            <b>{event.name}</b>
            <div className="ev-actions">
              <button className="btn ghost sm" onClick={share}>{copied ? 'Link copied' : 'Share check-in link'}</button>
              <button className="btn ghost sm" disabled={busy === 'leave'} onClick={leave}>Leave event</button>
            </div>
            {isHost && !event.clock_started_at && (
              <div className="ev-clockset">
                <label className="muted">Minutes
                  <input type="number" inputMode="numeric" min={1} max={600} value={mins}
                    onChange={e => setMins(Math.max(1, Math.min(600, Number(e.target.value) || 1)))} />
                </label>
                <button className="btn grad" disabled={busy === 'clock'} onClick={startClock}>Start the {mins}-minute clock</button>
              </div>
            )}
            {isHost && event.clock_started_at && (
              <div className="ev-clockset">
                <span className="muted">{event.clock_minutes ?? 90}-minute clock started {fmtTime(new Date(event.clock_started_at))}</span>
                <button className="btn ghost sm" disabled={busy === 'clock'} onClick={stopClock}>Stop / reset</button>
              </div>
            )}
            {err?.id === 'clock' && <p className="err">{err.msg}</p>}
          </div>
        )}

        <section className="ev-group"><h3>Always open</h3><ul>{(() => {
          const e = sampleEvent(), mine = isSample(event)
          return (
            <li className={'ev card' + (mine ? ' mine' : '')}>
              <div className="ev-main">
                <b>Sample night</b>
                <span className="muted">Sample data · try every part of the app, any time</span>
              </div>
              {mine
                ? <span className="ev-here"><i />You're here</span>
                : <button className="btn ghost sm" disabled={busy === e.id} onClick={() => doCheckIn(SAMPLE_CODE, e.id)}>Open</button>}
            </li>
          )
        })()}</ul></section>

        {isLocal && (
          <div className="card">
            <p className="muted">Real events need GitHub: check in, meet people, and your commits come in. Your guest diary stays on this phone until you keep it.</p>
            <button className="btn dark sm" onClick={keepWithGitHub}><Icon name="github" size={16} />Keep with GitHub</button>
          </div>
        )}

        {!isLocal && <form className="ev-code" onSubmit={e => { e.preventDefault(); if (code.trim()) doCheckIn(code, 'code') }}>
          <input value={code} onChange={e => setCode(e.target.value)} placeholder="Event code" autoCapitalize="characters" aria-label="Event code" />
          <button className="btn grad sm" disabled={!code.trim() || busy === 'code'}>Check in</button>
        </form>}
        {err?.id === 'code' && <p className="err">{err.msg}</p>}

        {group('Now', nowList)}
        {group('Coming', coming)}
        {group('Past', past)}

        <button className="btn ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
