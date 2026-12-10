// Event clock: slim countdown (events.clock_minutes) under the header + 'mark' toasts from the private event channel.
import { useEffect, useState } from 'react'
import { useSession } from '../../lib/session'
import { supabase, type EventRow } from '../../lib/supabase'
import './events.css'

export function EventClock() {
  const { event, setEvent } = useSession()
  const [now, setNow] = useState(Date.now())
  const [toast, setToast] = useState<string | null>(null)
  const id = event?.id

  // refetch so clock_started_at is current
  useEffect(() => {
    if (!id) return
    supabase.from('events').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      if (data && (data as EventRow).clock_started_at !== event?.clock_started_at) setEvent(data as EventRow)
    })
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  // private broadcast channel: marks (and pick up clock start)
  useEffect(() => {
    if (!id) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let ch: ReturnType<typeof supabase.channel> | undefined
    let dead = false
    ;(async () => {
      await supabase.realtime.setAuth()
      if (dead) return
      ch = supabase.channel('event:' + id, { config: { private: true } })
        .on('broadcast', { event: 'mark' }, ({ payload }) => {
          setToast(String(payload?.label ?? 'Mark'))
          clearTimeout(timer); timer = setTimeout(() => setToast(null), 6000)
          supabase.from('events').select('*').eq('id', id).maybeSingle().then(({ data }) => { if (data) setEvent(data as EventRow) })
        })
        .subscribe()
    })()
    return () => { dead = true; clearTimeout(timer); if (ch) supabase.removeChannel(ch) }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const started = event?.clock_started_at ? new Date(event.clock_started_at).getTime() : null
  useEffect(() => {
    if (!started) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [started])

  const LEN = (event?.clock_minutes ?? 90) * 60 * 1000
  let bar = null
  if (started) {
    const left = Math.max(0, started + LEN - now)
    const pct = Math.min(100, ((LEN - left) / LEN) * 100)
    const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000)
    bar = (
      <div className={'ev-clock' + (left <= 0 ? ' done' : left < 5 * 60000 ? ' urgent' : '')} role="timer" aria-label="Time left">
        <div className="ev-fill grad" style={{ width: pct + '%' }} />
        <span>{left > 0 ? <><b>{`${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`}</b> left</> : <b>Time's up</b>}</span>
      </div>
    )
  }
  return <>
    {bar}
    {toast && <div className="ev-toast" role="status"><i className="grad" />{toast}</div>}
  </>
}

export default EventClock
