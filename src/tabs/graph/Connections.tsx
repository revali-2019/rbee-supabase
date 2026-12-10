// "Your night, connected": memory graph from my_graph(event), live via Realtime on graph_links.
import { useCallback, useEffect, useState } from 'react'
import { supabase, track } from '../../lib/supabase'
import { useSession } from '../../lib/session'
import './graph.css'

type Node = { id: number; label: string; kind: 'topic' | 'tool'; stuck: boolean; n: number }
type Person = { id: string; name: string; avatar_url: string | null; face_seed: string | null; labels: string[]; both_stuck: boolean }
type Graph = { topics: Node[]; same: Person[]; met: unknown[]; built_with: unknown[] }

const W = 320, C = W / 2, R1 = 82, R2 = 140
const short = (s: string, n = 14) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const pos = (i: number, n: number, r: number, off = 0) => {
  const a = -Math.PI / 2 + off + (2 * Math.PI * i) / Math.max(n, 1)
  return { x: C + r * Math.cos(a), y: C + r * Math.sin(a) }
}
const nameOf = (b: unknown) => (typeof b === 'string' ? b : (b as { name?: string; login?: string })?.name ?? (b as { login?: string })?.login ?? '')

function Avatar({ p, size = 32 }: { p: Person; size?: number }) {
  if (p.avatar_url) return <img className="g-av" src={p.avatar_url} width={size} height={size} alt="" />
  return <span className="g-av g-ini" style={{ width: size, height: size }}>{(p.name || 'G').slice(0, 1).toUpperCase()}</span>
}

export default function Connections() {
  const { user, event } = useSession()
  const eventId = event?.id ?? null
  const [g, setG] = useState<Graph | null>(null)
  const [pulse, setPulse] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_graph', { p_event: eventId })
    if (!error && data) setG(data as Graph)
  }, [eventId])

  useEffect(() => { load() }, [load])

  useEffect(() => {
    if (!user) return
    let t: ReturnType<typeof setTimeout> | undefined
    const ch = supabase.channel(`graph-links-${user.id}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'graph_links', filter: `user_id=eq.${user.id}` }, () => {
        clearTimeout(t)
        t = setTimeout(() => { load(); setPulse(true); setTimeout(() => setPulse(false), 1200) }, 400)
      })
      .subscribe()
    const onMoment = () => setTimeout(load, 8000)
    window.addEventListener('diary:moment', onMoment)
    return () => { clearTimeout(t); supabase.removeChannel(ch); window.removeEventListener('diary:moment', onMoment) }
  }, [user?.id, load]) // eslint-disable-line react-hooks/exhaustive-deps

  const nodes = (g?.topics ?? []).slice(0, 8)
  const topics = (g?.topics ?? []).filter((t) => t.kind === 'topic')
  const tools = (g?.topics ?? []).filter((t) => t.kind === 'tool')
  const same = [...(g?.same ?? [])].sort((a, b) => Number(b.both_stuck) - Number(a.both_stuck) || b.labels.length - a.labels.length)
  const people = same.slice(0, 6)
  const builtWith = (g?.built_with ?? []).map(nameOf).filter(Boolean)
  const empty = g && !g.topics.length

  const myStuck = new Set((g?.topics ?? []).filter((t) => t.stuck).map((t) => t.label))
  const stuckWith = (p: Person) => p.labels.filter((l) => myStuck.has(l))
  const npos = new Map(nodes.map((n, i) => [n.label, pos(i, nodes.length, R1)]))

  return (
    <div className={'card g-card' + (pulse ? ' g-pulse' : '')}>
      <div className="g-head">
        <h3>Your night, connected</h3>
        <span className="pill g-live"><i />Live</span>
      </div>
      {!g && <p className="muted">Loading your graph…</p>}
      {empty && (
        <div className="g-empty">
          <svg viewBox="0 0 120 60" width="120" height="60" aria-hidden="true">
            <circle cx="60" cy="30" r="9" className="g-me" />
            {[0, 1, 2, 3].map((i) => { const a = (i * Math.PI) / 2 + 0.5; return <g key={i}><line x1="60" y1="30" x2={60 + 42 * Math.cos(a)} y2={30 + 22 * Math.sin(a)} className="g-edge dashed" /><circle cx={60 + 42 * Math.cos(a)} cy={30 + 22 * Math.sin(a)} r="4" className="g-ghost" /></g> })}
          </svg>
          <p className="muted">Add a moment and watch your night connect.</p>
          <button className="btn ghost sm" onClick={() => { track('graph_empty_add'); window.dispatchEvent(new CustomEvent('diary:tab', { detail: 'diary' })) }}>Add a moment</button>
        </div>
      )}
      {g && !empty && (
        <>
          <svg className="g-svg" viewBox={`0 0 ${W} ${W}`} role="img" aria-label="Your topics, tools and people who share them">
            <defs>
              <linearGradient id="g-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--a1)" /><stop offset="1" stopColor="var(--a2)" /></linearGradient>
            </defs>
            <circle cx={C} cy={C} r={R1} className="g-ring" />
            {people.length > 0 && <circle cx={C} cy={C} r={R2} className="g-ring" />}
            {people.map((p, i) => {
              const pp = pos(i, people.length, R2, Math.PI / people.length)
              return p.labels.map((l) => { const np = npos.get(l); return np ? <line key={p.id + l} x1={pp.x} y1={pp.y} x2={np.x} y2={np.y} className={'g-edge ' + (p.both_stuck && myStuck.has(l) ? 'stuck' : 'peer')} /> : null })
            })}
            {nodes.map((n) => { const p = npos.get(n.label)!; return <line key={'e' + n.id} x1={C} y1={C} x2={p.x} y2={p.y} className="g-edge" /> })}
            <circle cx={C} cy={C} r="22" fill="url(#g-grad)" />
            <text x={C} y={C + 4} textAnchor="middle" className="g-me-t">you</text>
            {nodes.map((n) => {
              const p = npos.get(n.label)!
              return (
                <g key={n.id}>
                  <circle cx={p.x} cy={p.y} r={n.kind === 'tool' ? 7 : 9} className={'g-node ' + n.kind + (n.stuck ? ' stuck' : '')} />
                  <text x={p.x} y={p.y + (p.y < C ? -14 : 22)} textAnchor="middle" className="g-label">{short(n.label)}</text>
                </g>
              )
            })}
            {people.map((p, i) => {
              const pp = pos(i, people.length, R2, Math.PI / people.length)
              return (
                <g key={p.id}>
                  <circle cx={pp.x} cy={pp.y} r="12" className={'g-person' + (p.both_stuck ? ' stuck' : '')} />
                  <text x={pp.x} y={pp.y + 4} textAnchor="middle" className="g-person-t">{(p.name || 'G').slice(0, 1).toUpperCase()}</text>
                </g>
              )
            })}
          </svg>
          <div className="g-legend muted"><span><i className="topic" />topic</span><span><i className="tool" />tool</span><span><i className="stuck" />stuck</span>{people.length > 0 && <span><i className="person" />people</span>}</div>

          {topics.length > 0 && <div className="g-sec"><b>Working on</b>
            <div className="g-chips">{topics.map((t) => <span key={t.id} className={'g-chip' + (t.stuck ? ' stuck' : '')} title={t.stuck ? 'stuck' : ''}>{t.stuck && <em>stuck</em>}{t.label}</span>)}</div></div>}

          {(tools.length > 0 || builtWith.length > 0) && <div className="g-sec"><b>Built with</b>
            <div className="g-chips">
              {tools.map((t) => <span key={t.id} className="g-chip tool">{t.label}</span>)}
              {builtWith.map((b) => <span key={b} className="g-chip person">{b}</span>)}
            </div></div>}

          <div className="g-sec"><b>On the same things tonight</b>
            {same.length === 0 && <p className="muted g-small">Nobody else yet. Shared moments from people here will link up as they come in.</p>}
            <ul className="g-same">
              {same.slice(0, 5).map((p) => (
                <li key={p.id}>
                  <Avatar p={p} />
                  <div>
                    <div className="g-name">{p.name}</div>
                    {p.both_stuck && stuckWith(p).length > 0
                      ? <div className="g-stuck">both stuck on {stuckWith(p).join(', ')}: go talk</div>
                      : <div className="muted g-small">{p.labels.join(' · ')}</div>}
                  </div>
                </li>
              ))}
            </ul>
            {same.length > 5 && <p className="muted g-small">+{same.length - 5} more on the same things</p>}
          </div>
        </>
      )}
    </div>
  )
}
