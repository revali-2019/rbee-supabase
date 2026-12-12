// Desktop landing (1000 px and wider): the sample night plays itself. A flat isometric hackathon room where people walk,
// talk, hold phones together and demo; a phone acting out each step before the moment lands in the diary; the Supabase
// products stacking up in the bottom bar; then the memory story and "Interested? Try it now." Sample data only; no database calls.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PixelFace } from '../tabs/people/PixelFace'
import { CharHead } from './CharHead'
import { SHARE_ICONS } from './shareIcons'
import { KIcon } from '../tabs/diary/kinds'
import { Icon } from '../ui/Icon'
import QRCode from 'qrcode'
import { BEATS, INVITE, LOOP, OVERLAY, PRODUCT_INFO, PRODUCTS, SPEED, STORY, clock, type Beat, type Product } from './script'
import './replay.css'

// ── isometric helpers ─────────────────────────────────────────────────────────
const S = 40
const P = (x: number, y: number, z = 0): [number, number] => [(x - y) * 0.866 * S, (x + y) * 0.5 * S - z * S]
const pts = (...p: [number, number][]) => p.map(q => q.join(',')).join(' ')

function Box({ x, y, w, d, h, z = 0, cls = '' }: { x: number; y: number; w: number; d: number; h: number; z?: number; cls?: string }) {
  const t = z + h
  return <g className={'iso ' + cls}>
    <polygon className="side-l" points={pts(P(x, y + d, z), P(x + w, y + d, z), P(x + w, y + d, t), P(x, y + d, t))} />
    <polygon className="side-r" points={pts(P(x + w, y, z), P(x + w, y + d, z), P(x + w, y + d, t), P(x + w, y, t))} />
    <polygon className="top" points={pts(P(x, y, t), P(x + w, y, t), P(x + w, y + d, t), P(x, y + d, t))} />
  </g>
}

// ── the room ──────────────────────────────────────────────────────────────────
const TABLES: [number, number][] = [[1, 2], [4, 2], [7, 2], [1, 5], [4, 5], [7, 5]]
const TW = 2.2, TD = 1.1, TH = 0.45
type Seat = { id: string; x: number; y: number; table: number }
const SEATS: Seat[] = TABLES.flatMap(([tx, ty], i) => [0, 1].map(k => ({ id: `p${i}${k}`, x: tx + 0.55 + k * 1.1, y: ty + TD + 0.4, table: i })))
const YOU = 'p40', JORDAN = 'p50', ALEX = 'p11', SAM = 'p41', MAYA = 'p31', LEE = 'p20'
const CHAR: Record<string, 'jordan' | 'sam' | 'alex' | 'maya'> = { [JORDAN]: 'jordan', [SAM]: 'sam', [ALEX]: 'alex', [MAYA]: 'maya' }
// Hold together: four people stand in a ring, hold, and let go at the same moment.
const RING = [YOU, ALEX, MAYA, LEE]
const HOLD = [63, 66.5] // night minutes: holding, then everyone lets go
const at = (k: Beat['kind']) => BEATS.find(b => b.kind === k)!.at
const seat = (id: string) => SEATS.find(s => s.id === id)!

// Spots people walk to.
const SPOT = { board: [1.15, 4.25], jordan: [6.85, 6.95], stage: [5, 0.75], snack1: [8.7, 8.2], snack2: [9.3, 8.25], chat1: [3.3, 4.3], chat2: [3.95, 4.5], ring0: [5.2, 7.85], ring1: [6.35, 7.05], ring2: [7.5, 7.85], ring3: [6.35, 8.5] } as const
type Key = [number, number, number] // [night minute, x, y]
const sat = (id: string, t: number): Key => [t, seat(id).x, seat(id).y]
const go = (t: number, sp: readonly [number, number]): Key => [t, sp[0], sp[1]]
// Who walks where, and when (they hold each spot between two keys).
const WALKS: Record<string, Key[]> = {
  [YOU]: [sat(YOU, 8.5), go(10.5, SPOT.board), go(13.5, SPOT.board), sat(YOU, 15.5), sat(YOU, 54), go(56.5, SPOT.jordan), go(60, SPOT.jordan), go(62.5, SPOT.ring0), go(70.5, SPOT.ring0), sat(YOU, 73), sat(YOU, 77), go(79.5, SPOT.stage), go(85, SPOT.stage), sat(YOU, 87.5)],
  [ALEX]: [sat(ALEX, 19), go(21.5, SPOT.snack1), go(27, SPOT.snack1), sat(ALEX, 29.5), sat(ALEX, 59.5), go(62.5, SPOT.ring1), go(70.5, SPOT.ring1), sat(ALEX, 73.5)],
  [MAYA]: [sat(MAYA, 60), go(62.5, SPOT.ring2), go(70.5, SPOT.ring2), sat(MAYA, 73)],
  [LEE]: [sat(LEE, 59), go(62.6, SPOT.ring3), go(70.5, SPOT.ring3), sat(LEE, 74)],
  p21: [sat('p21', 29), go(31.5, SPOT.chat2), go(43, SPOT.chat2), sat('p21', 45.5)],
  p30: [sat('p30', 29.5), go(31.5, SPOT.chat1), go(43, SPOT.chat1), sat('p30', 45)],
  p01: [sat('p01', 62), go(64.5, SPOT.snack2), go(71, SPOT.snack2), sat('p01', 73.5)],
}
const ease = (u: number) => u * u * (3 - 2 * u)
function where(id: string, t: number): { x: number; y: number; walking: boolean } {
  const k = WALKS[id], s = seat(id)
  if (!k || t <= k[0][0]) return { x: s.x, y: s.y, walking: false }
  for (let i = 1; i < k.length; i++) if (t < k[i][0]) {
    const [t0, x0, y0] = k[i - 1], [t1, x1, y1] = k[i], u = ease((t - t0) / (t1 - t0))
    return { x: x0 + (x1 - x0) * u, y: y0 + (y1 - y0) * u, walking: x0 !== x1 || y0 !== y1 }
  }
  const [, x, y] = k[k.length - 1]; return { x, y, walking: false }
}
const onStage = (x: number, y: number) => x > 3.4 && x < 6.6 && y < 1.3
const head = (id: string, t: number): [number, number] => {
  const w = where(id, t), [px, py] = P(w.x, w.y, onStage(w.x, w.y) ? 0.12 : 0); return [px, py - 46]
}

function Person({ id, t, i, bubble }: { id: string; t: number; i: number; bubble?: string }) {
  const w = where(id, t), [px, py] = P(w.x, w.y, onStage(w.x, w.y) ? 0.12 : 0)
  const bob = w.walking ? -Math.abs(Math.sin(t * 9)) * 4 : 0
  const you = id === YOU
  return <g className={'person' + (t >= i * 0.28 ? ' in' : '') + (you ? ' you' : '') + (w.walking ? ' walking' : '')} transform={`translate(${px} ${py + bob})`}>
    <ellipse className="shadow" cx="0" cy={2 - bob} rx="13" ry="6" />
    <rect className="body" x="-10" y="-26" width="20" height="26" rx="9" />
    <g transform="translate(-11 -50)"><rect className="frame" x="-2" y="-2" width="26" height="26" rx="6" />{CHAR[id] ? <CharHead who={CHAR[id]} size={22} /> : <PixelFace seed={'room-' + id} size={22} />}</g>
    {you && <text className="tag" y="-60" textAnchor="middle">you</text>}
    {bubble && <g className="say pop" transform={`translate(10 ${you ? -86 : -70})`}><rect x="0" y="-14" width={bubble.length * 7 + 14} height="20" rx="10" /><text x="7" y="0">{bubble}</text></g>}
  </g>
}

function Laptop({ s, lit }: { s: Seat; lit: boolean }) {
  const ty = TABLES[s.table][1]
  const x = s.x - 0.3, y = ty + 0.45
  return <g className={'laptop' + (lit ? ' lit' : '')}>
    <Box x={x} y={y} w={0.6} d={0.4} h={0.04} z={TH} cls="base" />
    <polygon className="screen" points={pts(P(x, y, TH + 0.04), P(x + 0.6, y, TH + 0.04), P(x + 0.6, y, TH + 0.5), P(x, y, TH + 0.5))} />
  </g>
}

function Whiteboard() {
  const q = (y0: number, y1: number, z0: number, z1: number, x = 0.5) => pts(P(x, y0, z0), P(x, y1, z0), P(x, y1, z1), P(x, y0, z1))
  return <g className="wb">
    <line className="wb-leg" x1={P(0.5, 3.5, 0)[0]} y1={P(0.5, 3.5, 0)[1]} x2={P(0.5, 3.5, 0.6)[0]} y2={P(0.5, 3.5, 0.6)[1]} />
    <line className="wb-leg" x1={P(0.5, 4.9, 0)[0]} y1={P(0.5, 4.9, 0)[1]} x2={P(0.5, 4.9, 0.6)[0]} y2={P(0.5, 4.9, 0.6)[1]} />
    <polygon className="wb-board" points={q(3.35, 5.05, 0.6, 1.85)} />
    <polygon className="wb-n1" points={q(3.55, 3.85, 1.25, 1.55, 0.49)} /><polygon className="wb-n2" points={q(3.95, 4.25, 1.2, 1.5, 0.49)} />
    <polygon className="wb-n3" points={q(4.35, 4.65, 1.25, 1.55, 0.49)} /><polygon className="wb-n4" points={q(4.0, 4.6, 0.75, 0.95, 0.49)} />
  </g>
}

function Room({ t, beat }: { t: number; beat: Beat | null }) {
  const since = beat ? t - beat.at : 99
  const yourLaptopLit = !!beat && (beat.kind === 'commit' || beat.kind === 'prompt' || beat.kind === 'team') && since < 4
  const here = Math.min(47, Math.round(12 + t * 2.4))
  const chatting = t > 32 && t < 43
  const bubbles: Record<string, string> = {}
  if (chatting) bubbles[Math.floor(t / 1.6) % 2 ? 'p21' : 'p30'] = Math.floor(t / 3.2) % 2 ? 'RLS?' : 'ha!'
  if (t > 57 && t < 60) bubbles[JORDAN] = 'hi!'
  if (t > HOLD[0] && t < HOLD[0] + 2) bubbles[YOU] = 'everyone hold…'
  if (t > HOLD[0] + 2 && t < HOLD[1]) bubbles[ALEX] = '3, 2, 1…'
  if (t > HOLD[1] && t < HOLD[1] + 2.5) bubbles[MAYA] = 'let go!'
  if (t > 80 && t < 84) bubbles[YOU] = 'demo time'
  // painter's order: everything by depth (x + y)
  const items: { d: number; n: ReactNode }[] = [
    { d: 3.9, n: <Whiteboard key="wb" /> },
    { d: 16.4, n: <g key="snack"><Box x={8.4} y={7.05} w={1.3} d={0.75} h={0.42} cls="table" /><ellipse className="pizza" cx={P(9.05, 7.42, 0.43)[0]} cy={P(9.05, 7.42, 0.43)[1]} rx="16" ry="8" /></g> },
    ...TABLES.map(([x, y], i) => ({ d: x + y + 1.5, n: <g key={'t' + i}><Box x={x} y={y} w={TW} d={TD} h={TH} cls="table" />
      {SEATS.filter(s => s.table === i).map(s => <Laptop key={s.id} s={s} lit={s.id === YOU ? yourLaptopLit : (Math.floor(t * 0.7 + s.x * 3) % 5 === 0)} />)}</g> })),
    ...SEATS.map((s, i) => { const w = where(s.id, t); return { d: w.x + w.y, n: <Person key={s.id} id={s.id} t={t} i={i} bubble={bubbles[s.id]} /> } }),
  ].sort((a, b) => a.d - b.d)

  const [wx, wy] = P(3, 0, 2.15) // projector screen, top-left corner on the back wall
  const [yx, yy] = head(YOU, t), [jx, jy] = head(JORDAN, t), [ax, ay] = head(ALEX, t), [sx, sy] = head(SAM, t)
  const team = t >= at('team'), connected = t >= at('people'), graph = t >= at('graph')
  return (
    <svg className="room" viewBox="-300 -130 660 520" role="img" aria-label="A hackathon room, replayed">
      <polygon className="floor" points={pts(P(0, 0), P(10, 0), P(10, 8.6), P(0, 8.6))} />
      {Array.from({ length: 9 }, (_, i) => <line key={i} className="grid" x1={P(i + 1, 0)[0]} y1={P(i + 1, 0)[1]} x2={P(i + 1, 8.6)[0]} y2={P(i + 1, 8.6)[1]} />)}
      {Array.from({ length: 8 }, (_, i) => <line key={'h' + i} className="grid" x1={P(0, i + 1)[0]} y1={P(0, i + 1)[1]} x2={P(10, i + 1)[0]} y2={P(10, i + 1)[1]} />)}
      <polygon className="wall-b" points={pts(P(0, 0), P(10, 0), P(10, 0, 2.4), P(0, 0, 2.4))} />
      <polygon className="screen-wall" points={pts(P(3, 0, 2.15), P(7, 0, 2.15), P(7, 0, 0.95), P(3, 0, 0.95))} />
      <g transform={`matrix(0.866 0.5 0 1 ${wx} ${wy})`} className="screen-text">
        <text x="10" y="22" className="s-small">{t > 79 && t < 85 ? 'NOW DEMOING · DEMO-APP' : `SAMPLE NIGHT · ${here} HERE`}</text>
        <text x="10" y="40" className="s-big">{clock(t)} PM</text>
        {t >= 41 && t < 48 && <text x="88" y="40" className="s-small hi">● DEPLOYED</text>}
      </g>
      <Box x={3.4} y={0.15} w={3.2} d={1.15} h={0.12} cls="stage" />
      {items.map(i => i.n)}
      {team && (t < 60 || t > 73) && <><path className={'link team' + (t - at('team') < 1.5 ? ' draw' : '')} d={`M${yx} ${yy - 4} Q ${(yx + sx) / 2} ${Math.min(yy, sy) - 40} ${sx} ${sy - 4}`} />
        <g transform={`translate(${(yx + sx) / 2} ${Math.min(yy, sy) - 46})`} className="topic-pill team pop"><rect x="-50" y="-12" width="100" height="22" rx="11" /><text textAnchor="middle" y="3">BUILT WITH</text></g></>}
      {connected && <path className={'link' + (t - at('people') < 1.5 ? ' draw' : '')} d={`M${yx} ${yy} Q ${(yx + jx) / 2} ${Math.min(yy, jy) - 60} ${jx} ${jy}`} />}
      {graph && <>
        <path className="link topic draw" d={`M${ax} ${ay} Q ${(ax + yx) / 2 + 30} ${Math.min(ay, yy) - 40} ${yx} ${yy}`} />
        <g transform={`translate(${(ax + yx) / 2 + 20} ${Math.min(ay, yy) - 70})`} className="topic-pill pop"><rect x="-44" y="-13" width="88" height="24" rx="12" /><text textAnchor="middle" y="4">Realtime</text></g>
      </>}
      <Together t={t} />
      <Fx beat={beat} since={since} at={[yx, yy]} />
    </svg>
  )
}

// Hold together in the room: rings pulse while everyone holds, then lines join all four when they let go.
function Together({ t }: { t: number }) {
  if (t < HOLD[0] - 0.5 || t > 70.4) return null
  const heads = RING.map(id => head(id, t))
  const holding = t < HOLD[1], fill = Math.min(1, (t - HOLD[0]) / (HOLD[1] - HOLD[0]))
  const [cx, cy] = heads.reduce(([a, b], [x, y]) => [a + x / 4, b + y / 4], [0, 0])
  return <g className="tg">
    {holding && heads.map(([x, y], k) => t > HOLD[0] + k * 0.5 && <g key={k}><circle className="tg-pulse" cx={x} cy={y + 2} r="18" style={{ animationDelay: `${k * 0.15}s` }} />
      <circle className="tg-arc" cx={x} cy={y + 2} r="16" pathLength={1} strokeDasharray={`${fill} 1`} /></g>)}
    {!holding && <>
      {heads.flatMap((a, i) => heads.slice(i + 1).map((b, k) => <line key={i + '-' + k} className="tg-line" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />))}
      {t < HOLD[1] + 1.2 && <circle className="tg-burst" cx={cx} cy={cy} r="10" />}
      <g transform={`translate(${cx} ${cy - 58})`} className="topic-pill pop"><rect x="-62" y="-12" width="124" height="22" rx="11" /><text textAnchor="middle" y="3">CONNECTED · 3</text></g>
    </>}
  </g>
}

function Fx({ beat, since, at: [x, y] }: { beat: Beat | null; since: number; at: [number, number] }) {
  if (!beat || since > 5.5 || beat.fx === 'wrapped') return null
  if (beat.fx === 'together' && since < HOLD[1] - HOLD[0]) return null // the chip waits for everyone to let go
  const label = beat.fx === 'together' ? 'Connected with Alex, Maya and Lee' : beat.fx === 'voice' && since > 2.6 ? '“' + (beat.body ?? '') + '”' : beat.fx === 'ask' && since > 2.4 ? beat.body ?? '' : beat.title
  const icon = beat.fx === 'ask' ? 'sparkle' : beat.fx === 'connect' || beat.fx === 'together' || beat.fx === 'graph' || beat.fx === 'team' ? 'group' : beat.kind
  const w = Math.min(300, 40 + label.length * 6.4)
  return <g key={beat.at + (label === beat.title ? 'a' : 'b')}>
    {beat.fx === 'flash' && since < 1 && <circle className="flash" cx={x} cy={y} r="30" />}
    {beat.fx === 'deploy' && since < 2.5 && Array.from({ length: 14 }, (_, i) => <circle key={i} className="confetti" cx={x} cy={y} r="3"
      style={{ ['--dx' as string]: `${Math.cos(i * 0.45) * (40 + (i % 3) * 18)}px`, ['--dy' as string]: `${-30 - Math.sin(i * 0.9) ** 2 * 50}px`, animationDelay: `${(i % 4) * 0.05}s` }} />)}
    {beat.fx === 'voice' && since < 2.6 && <g transform={`translate(${x - 22} ${y - 40})`}>{Array.from({ length: 7 }, (_, i) =>
      <rect key={i} className="wave" x={i * 6} y="-10" width="3.5" height="20" rx="2" style={{ animationDelay: `${i * 0.09}s` }} />)}</g>}
    <g className="chip rise" transform={`translate(${Math.max(-290, Math.min(350 - w, x - w / 2))} ${y - 92})`}>
      <rect width={w} height="30" rx="15" />
      <g transform="translate(10 6) scale(.75)" className="chip-ic"><KIconSvg name={icon} /></g>
      <text x="34" y="20">{label.length > 44 ? label.slice(0, 43) + '…' : label}</text>
    </g>
  </g>
}
// KIcon renders an <svg>; inside the room we need a <g>, so draw its path the same way.
function KIconSvg({ name }: { name: string }) {
  return <foreignObject width="24" height="24"><span className="ki"><KIcon name={name} size={24} /></span></foreignObject>
}

// Sample QR codes, drawn like the app draws them (sample links only).
function Qr({ text, size, dark = '#121626' }: { text: string; size: number; dark?: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => { QRCode.toDataURL(text, { margin: 1, width: size * 3, color: { dark, light: '#ffffff' }, errorCorrectionLevel: 'M' }).then(setSrc) }, [text, size, dark])
  return src ? <img className="q-img" src={src} width={size} height={size} alt="" /> : <span className="q-img" style={{ width: size, height: size }} />
}

// ── the phone: shows what you do, then the moment lands in the diary ─────────
const KIND_ICON: Record<string, string> = { people: 'group', team: 'group', together: 'group' }
function Screen({ b, since }: { b: Beat; since: number }) {
  const typed = (txt: string, rate = 9) => txt.slice(0, Math.max(0, Math.floor(since * rate)))
  switch (b.screen) {
    case 'team': return since < 1.5
      ? <div className="sc sc-toast"><div className="sc-note"><KIcon name="commit" size={16} /><span><b>New commit · d4e5f6a</b><small>Co-authored-by: Sam (sample)</small></span></div>
          <small className="sc-why">A co-author on your commit → Built with</small></div>
      : <div className="sc sc-people"><p className="sc-h">People · built with</p>
          <div className="sc-repo"><KIcon name="repo" size={14} />sample-org/demo-app</div>
          <div className="sc-row"><PixelFace seed="room-p40" size={34} /><span><b>You</b><small>4 commits tonight</small></span></div>
          <div className="sc-row new"><CharHead who="sam" size={34} /><span><b>Sam (sample)</b><small>Co-author on 1 commit · 6:47</small></span><i className="sc-badge">NEW</i></div>
          <small className="sc-ok">✓ Same repo, same night: added to People.</small></div>
    case 'checkin': return <div className="sc sc-live">
      <div className="q-card"><span className="q-frame grad"><Qr text="https://rbee-supabase.vercel.app/?e=SAMPLE" size={104} /></span><b>Scan to start your diary</b><small>checks you in to Sample night</small></div>
      {since > 1.6 && <div className="q-proj"><span className="eye">MY PROJECT</span><b>demo-app</b><span className="q-links"><i><Icon name="live" size={13} />App</i><i><Icon name="github" size={13} />Repo</i></span></div>}
      {since > 2.6 && <div className="q-repo"><Qr text="https://github.com/sample-org/demo-app" size={46} /><span><b>Open source</b><small>github.com/sample-org/demo-app</small></span></div>}
    </div>
    case 'note': case 'milestone': return <div className="sc sc-sheet"><p className="sc-h">{b.screen === 'note' ? 'New note' : 'Milestone'}</p>
      <div className="sc-input">{typed(b.title, 14)}<i className="caret" /></div><span className="sc-btn">Save moment</span></div>
    case 'camera': return <div className="sc sc-cam">
      <div className={'sc-view' + (since > 1.5 ? ' shot' : '')}><img src={b.img} alt="" /><i className="sc-focus" />{since > 1.6 && <span className="sc-saved">Saved · private bucket</span>}</div>
      <div className="sc-camrow"><span className="sc-thumb">{since > 1.6 && <img src={b.img} alt="" />}</span><i className={'sc-shutter' + (since > 1.2 && since < 1.6 ? ' press' : '')} /><span className="sc-mode">PHOTO</span></div></div>
    case 'push': return <div className="sc sc-toast"><div className="sc-note"><KIcon name={b.kind === 'prompt' ? 'prompt' : 'commit'} size={16} />
      <span><b>{b.kind === 'prompt' ? 'Prompt saved' : 'New commit'}</b><small>{b.title}</small></span></div></div>
    case 'voice': {
      const words = (b.body ?? '').split(' '), shown = Math.min(words.length, Math.floor(Math.max(0, since - 0.6) * 5))
      return <div className="sc sc-voice"><div className="sc-rec">{Array.from({ length: 11 }, (_, i) => <i key={i} style={{ animationDelay: `${i * 0.07}s` }} />)}</div>
        <b>{shown < words.length ? '0:0' + Math.min(9, Math.floor(since * 2)) + ' · listening' : 'Transcript ready'}</b>
        <p className="sc-caption">{words.slice(0, shown).join(' ')}{shown < words.length && <i className="caret" />}</p>
        <small>{shown < words.length ? 'Multilingual · English, Italian, French, Tamil…' : 'Queued → transcribed by an Edge Function'}</small></div>
    }
    case 'ask': return <div className="sc sc-ask">
      <p className="q">{typed(b.title, 16)}</p>
      {since > 1.4 && since < 3.2 && <div className="sc-search"><small>Searching your night by meaning…</small>
        {['Idea: a diary that writes itself', 'Voice note · the live timeline works', 'Set up the app and the database'].map((m, i) =>
          <span key={m} className={'sc-hit' + (i === 1 && since > 2.2 ? ' match' : '')} style={{ animationDelay: `${i * 0.12}s` }}>{m}</span>)}</div>}
      {since > 3.2 && <><p className="a"><KIcon name="sparkle" size={14} /><span>At <b>6:28</b>. You said: “the live timeline works on every phone.”</span></p>
        <span className="sc-cite"><KIcon name="voice" size={13} />Voice note · 6:28</span></>}</div>
    case 'hold': return since < 3
      ? <div className="sc sc-center"><span className="q-seg"><i className={since < 1.5 ? 'on' : ''}>Meet badge</i><i className={since >= 1.5 ? 'on' : ''}>LinkedIn</i></span>
          {since < 1.5
            ? <div className="q-card"><span className="q-frame pink"><Qr text="https://rbee-supabase.vercel.app/?meet=SAMPLE3FA9" size={120} /><i className="q-mid pink"><Icon name="people" size={18} /></i></span><b>Scan to meet me</b><small>or hold phones together</small></div>
            : <div className="q-card"><span className="q-frame blue"><Qr text="https://www.linkedin.com/in/sample" size={120} dark="#0a2540" /><i className="q-mid blue">in</i></span><b>Scan for my LinkedIn</b><small>Jordan scans it…</small></div>}
        </div>
      : <div className="sc sc-center"><div className="sc-card"><CharHead who="jordan" size={56} /><b>Jordan (sample)</b><small>Building live chat for events</small>
          <span className="sc-tags"><i>Realtime</i><i>RLS</i></span>
          <span className="sc-links"><span className="li">in</span>LinkedIn<span className="gh"><KIcon name="repo" size={12} /></span>GitHub</span></div>
        <small className="sc-ok">✓ Saved to People</small></div>
    case 'together': {
      const ring = [{ n: 'you', h: <PixelFace seed={'room-' + YOU} size={30} /> }, { n: 'Alex', h: <CharHead who="alex" size={30} /> }, { n: 'Maya', h: <CharHead who="maya" size={30} /> }, { n: 'Lee', h: <PixelFace seed={'room-' + LEE} size={30} /> }]
      const len = HOLD[1] - HOLD[0], pressed = since > 0.8 && since < len, gone = since >= len
      const holders = pressed ? Math.min(4, 1 + Math.floor((since - 0.8) / 0.55)) : gone ? 4 : 0
      return <div className="sc sc-tg">
        <p className="tg-h">Hold together</p>
        {!gone && <small className="tg-sub">Everyone presses and holds, then lets go at the same time.</small>}
        <div className={'tg-btn' + (pressed ? ' on' : '') + (gone ? ' done' : '')}>
          <span className="tg-fill" style={{ width: `${pressed ? Math.min(100, ((since - 0.8) / (len - 0.8)) * 100) : gone ? 100 : 0}%` }} />
          <Icon name="people" size={26} />
          <b>{gone ? (since < len + 1 ? 'Let go!' : 'Connected') : pressed ? (holders < 4 ? `Holding… ${holders} of 4` : 'Everyone is holding') : 'Hold together'}</b>
        </div>
        <div className="tg-here"><small>Here now · {ring.length}</small><div>{ring.map((r, k) => <span key={r.n} className={'tg-face' + (k < holders ? ' holding' : '')}>{r.h}</span>)}</div></div>
        {gone && since > len + 1 && <div className="tg-ok">{ring.slice(1).map((r, k) => since > len + 1.2 + k * 0.5 && <span key={r.n} className="tg-toast">{r.h}<b>Connected with {r.n}</b></span>)}
          {since > len + 3.2 && <small className="sc-ok">✓ You made 3 connections · in People</small>}</div>}
      </div>
    }
    case 'graph': return <div className="sc sc-graph"><svg viewBox="0 0 200 150">
      <line x1="100" y1="75" x2="40" y2="40" /><line x1="100" y1="75" x2="160" y2="35" /><line x1="100" y1="75" x2="150" y2="120" /><line x1="100" y1="75" x2="45" y2="115" />
      <circle cx="100" cy="75" r="22" className="c" /><text x="100" y="79">Realtime</text>
      {[[40, 40, 'RLS'], [160, 35, 'Jordan'], [150, 120, 'Alex'], [45, 115, 'voice']].map(([x, y, l]) => <g key={l as string}><circle cx={x} cy={y} r="15" /><text x={x} y={(y as number) + 3}>{l}</text></g>)}
    </svg><small>2 people here work on Realtime too</small></div>
    case 'memory': return <div className="sc sc-center"><div className="sc-pin grad"><KIcon name="sparkle" size={30} /></div><b>Making your memory…</b><small>Reading 11 moments</small></div>
  }
}

function Phone({ t, beat }: { t: number; beat: Beat | null }) {
  const since = beat ? t - beat.at : 99
  const hold = beat ? ({ ask: OVERLAY + 3.5, graph: OVERLAY + 2, hold: OVERLAY + 3, together: OVERLAY + 6, voice: OVERLAY + 1.5, team: OVERLAY + 1.5, checkin: OVERLAY + 1 } as Record<string, number>)[beat.screen] ?? OVERLAY : 0
  const over = beat && beat.screen !== 'memory' && since < hold ? beat : beat && beat.screen === 'memory' && since < 2 ? beat : null
  const land = (b: Beat) => b.at + (({ voice: OVERLAY + 1.5, hold: OVERLAY + 3, together: OVERLAY + 6, team: OVERLAY + 1.5, checkin: OVERLAY + 1 } as Record<string, number>)[b.screen] ?? OVERLAY)
  const moments = BEATS.filter(b => b.diary && land(b) <= t).reverse()
  // the tab the app would be on for what you are doing
  const tab = over ? (over.screen === 'ask' ? 'ask' : over.screen === 'hold' || over.screen === 'together' || over.screen === 'team' || over.screen === 'graph' ? 'people' : over.screen === 'checkin' ? 'live' : 'diary') : 'diary'
  return (
    <div className="phone" aria-hidden="true">
      <div className="ph-top"><img src="/favicon.svg" alt="" /><b>Hackathon Diary</b><span className="ph-cap"><i />Capturing</span></div>
      <div className="ph-row"><div className="ph-ev">Sample night · {clock(t)} PM</div><b className="ph-count" key={moments.length}>{moments.length} {moments.length === 1 ? "moment" : "moments"}</b></div>
      <ul className="ph-list">
        {moments.map(m => (
          <li key={m.at} className={'ph-m' + (t - land(m) < 2.5 ? ' new' : '')}>
            <span className={'ph-ic k-' + m.kind}><KIcon name={KIND_ICON[m.kind] ?? m.kind} size={16} /></span>
            <span className="ph-tx"><b>{m.title}</b>{m.img && <img className="ph-photo" src={m.img} alt="" />}{m.kind === 'voice' ? <small><em>“{m.body}”</em></small> : m.body && <small>{m.kind === 'commit' ? 'commit ' + m.body : m.body}</small>}</span>
            <time>{clock(m.at)}</time>
          </li>
        ))}
      </ul>
      <nav className="ph-bar">
        {([['diary', 'Diary'], ['ask', 'Ask AI']] as const).map(([id, l]) => <span key={id} className={'ph-tb' + (tab === id ? ' on' : '')}><Icon name={id} size={16} />{l}</span>)}
        <i className={'ph-plus' + (over && (over.screen === 'note' || over.screen === 'milestone') && since < 1 ? ' tap' : '')}>+</i>
        {([['people', 'People'], ['live', 'Live + QR']] as const).map(([id, l]) => <span key={id} className={'ph-tb' + (tab === id ? ' on' : '')}><Icon name={id} size={16} />{l}</span>)}
      </nav>
      {over && <div key={over.at} className="ph-over">{<Screen b={over} since={since} />}</div>}
    </div>
  )
}

// The memory: a story of slides, not one picture.
function Story({ t }: { t: number }) {
  const [s0, s1] = STORY
  const n = 5, each = (s1 - s0) / n
  const i = Math.min(n - 1, Math.max(0, Math.floor((t - s0) / each)))
  const p = Math.min(1, Math.max(0, (t - s0 - i * each) / each))
  const d = BEATS.filter(b => b.diary)
  const c = (k: string) => d.filter(b => b.kind === k).length
  const shipped = d.filter(b => b.kind === 'commit' || b.kind === 'milestone')
  const voice = BEATS.find(b => b.kind === 'voice')!
  const slides = [
    <div className="st st-title" key="0"><p className="w-eye">SAMPLE NIGHT · 6:00–7:30 PM</p><h3>A night of shipping</h3>
      <div className="w-tiles"><span><b>{c('commit')}</b>commits</span><span><b>{c('photo')}</b>photos</span><span><b>{c('voice')}</b>voice note</span><span><b>5</b>people met</span></div></div>,
    <div className="st st-collage" key="1"><p className="w-eye">THE NIGHT IN PICTURES</p>
      <div className="clg"><img className="pol p1" src="/replay/whiteboard.svg" alt="" /><img className="pol p2" src="/replay/demo.svg" alt="" />
        <span className="pol p3"><KIcon name="commit" size={14} />a1b2c3d<br /><b>Set up the app</b></span><span className="pol p4"><KIcon name="milestone" size={14} /><b>First deploy is live</b><br />6:41 PM</span></div></div>,
    <div className="st st-voice" key="2"><p className="w-eye">IN YOUR OWN WORDS · 6:28</p><div className="st-wave">{Array.from({ length: 22 }, (_, k) => <i key={k} style={{ height: `${20 + ((k * 37) % 60)}%` }} />)}</div>
      <blockquote>“{voice.body}”</blockquote></div>,
    <div className="st st-people" key="3"><p className="w-eye">YOUR PEOPLE TONIGHT</p>
      <p className="st-h">You built with</p><div className="st-faces"><span><CharHead who="sam" size={50} /><small>Sam</small></span></div>
      <p className="st-h">You made connections with</p><div className="st-faces">{(['jordan', 'alex', 'maya'] as const).map(w => <span key={w}><CharHead who={w} size={44} /><small>{w[0].toUpperCase() + w.slice(1)}</small></span>)}<span><PixelFace seed={'room-' + LEE} size={44} /><small>Lee</small></span></div></div>,
    <div className="st st-ship" key="4"><p className="w-eye">SHIPPED TONIGHT</p><ol>{shipped.map(b => <li key={b.at}><time>{clock(b.at)}</time>{b.title}</li>)}</ol>
      <div className="st-share">{(["LinkedIn", "X", "Bluesky"] as const).map(k => <span key={k} className={"sh-" + k.toLowerCase()}>{SHARE_ICONS[k]}{k}</span>)}</div></div>,
  ]
  return (
    <div className={'wrapped' + (t > s1 ? ' out' : '')}>
      <div className="st-bars">{slides.map((_, k) => <i key={k}><span style={{ width: k < i ? '100%' : k === i ? `${p * 100}%` : 0 }} /></i>)}</div>
      {slides[i]}
    </div>
  )
}

const REPO = 'https://github.com/revali-2019/rbee-supabase'
// Each beat links to the matching chapter of the flow diagram ("Under the hood", /flow/index.html#id).
// index.html is spelled out because the Vite dev server sends /flow/ to the app; Vercel serves both.
const FLOW: Record<string, string> = { checkin: 'guest', note: 'text', prompt: 'text', milestone: 'text', photo: 'photo', commit: 'repo', team: 'repo', voice: 'voice', ask: 'ask', people: 'meet', together: 'meet', graph: 'text', memory: 'submit' }

// ── timing ────────────────────────────────────────────────────────────────────
function useLoop() {
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const [t, setT] = useState(reduced ? 90 : 0)
  const pausedRef = useRef(false)
  useEffect(() => {
    if (reduced) return
    let last = performance.now(), raf = 0, acc = 0
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now
      if (!document.hidden) {
        acc += dt
        // hovering the room pauses the night, but the memory story and the ending always play through
        if (acc > 0.05) { const step = acc * SPEED; setT(v => (pausedRef.current && v < STORY[0] ? v : (v + step) % LOOP)); acc = 0 }
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [reduced])
  return { t, setT, pausedRef }
}

// Phone landing (under 1000 px): the same night in a phone-sized card. No room; the screen you hold already is the phone.
// The diary fills step by step, then the memory story plays, then a short "your night, kept" card before it loops.
export function MiniReplay() {
  const { t } = useLoop()
  const beat = [...BEATS].reverse().find(b => b.at <= t) ?? null
  const n = BEATS.filter(b => b.diary).length
  const story = t >= STORY[0] && t < STORY[1] + 0.8
  return (
    <div className="rp-mini" aria-label="A sample night, replayed">
      <div className="mini-screen">
        {story ? <Story t={t} />
          : t >= STORY[1] ? <div className="mini-end"><p className="rp-mono">90 minutes · {n} moments · 5 people</p><b>Your night, <em>kept.</em></b><small>Yours starts with one tap.</small></div>
          : <Phone t={t} beat={beat} />}
      </div>
      <div className="mini-cap" key={beat?.at ?? -1}>
        <span className="rp-mono">{story || t >= STORY[1] ? 'Memory' : 'You'}</span>
        <b>{story || t >= STORY[1] ? 'Your moments become a story' : beat?.action ?? 'Walk in'}</b>
        {!story && t < STORY[1] && beat && <small>{beat.products.join(' · ')}</small>}
      </div>
      <div className="mini-prog"><span style={{ width: `${(t / LOOP) * 100}%` }} /></div>
    </div>
  )
}

export default function ReplayHero({ onStart, busy, actions }: { onStart: () => void; busy: boolean; actions: ReactNode }) {
  const { t, setT, pausedRef } = useLoop()
  const beat = [...BEATS].reverse().find(b => b.at <= t) ?? null
  // products in the order they first join the night
  const order: Product[] = [...new Set(BEATS.filter(b => b.at <= t).flatMap(b => b.products))]
  return (
    <main className="rp">
      <header className="rp-mast">
        <nav className="rp-nav"><span className="rp-brand"><img src="/favicon.svg" alt="" />Hackathon Diary</span>
          <a href="/flow/index.html" target="_blank" rel="noopener" title="Step-by-step flow diagram of every tap through Supabase">Under the hood</a></nav>
        <a className="rp-gh" href={REPO} target="_blank" rel="noreferrer" title="Open source on GitHub"><Icon name="github" size={18} />GitHub</a></header>

      <section className="rp-copy">
        <p className="rp-mono rp-eye"><span className="rp-rule" />A DIARY THAT WRITES ITSELF</p>
        <h1>Hackathon <em>Diary</em></h1>
        <p className="rp-pitch">You build.<br />It keeps the diary.</p>
        <p className="rp-sub">Notes, photos, voice and commits become <b>moments</b> on one live timeline, then a story of your night.</p>
        <div className="rp-actions">
          <button className="rp-begin" onClick={onStart} disabled={busy}>{busy ? 'Opening your diary…' : <>Start my diary <span aria-hidden="true">→</span></>}</button>
        </div>
        <p className="rp-mono rp-live">No account needed · 90 min in 40 s</p>
        <div className="rp-alt">Already have a diary? {actions}</div>
      </section>

      <section className="rp-stage" style={{ opacity: t > LOOP - 2.5 || t < 0.8 ? 0 : 1 }} onMouseEnter={() => (pausedRef.current = true)} onMouseLeave={() => (pausedRef.current = false)}>
        <Room t={t} beat={beat} />
        {t >= STORY[0] && t < STORY[1] + 0.8 && <Story t={t} />}
      </section>

      {t >= INVITE[0] && t < INVITE[1] && <div className="rp-invite">
          <p className="rp-mono">90 MINUTES · {BEATS.filter(b => b.diary).length} MOMENTS · 5 PEOPLE</p>
          <h2>Interested? <em>Try it now.</em></h2>
          <p className="rp-inv-sub">Your next hackathon keeps its own diary. No account needed.</p>
          <button className="rp-begin" onClick={onStart} disabled={busy}>Start my diary <span aria-hidden="true">→</span></button>
        </div>}
      <aside className="rp-phone" style={{ opacity: t > LOOP - 2.5 || t < 0.8 ? 0.35 : 1 }}><Phone t={t} beat={beat} /></aside>

      <footer className="rp-cap">
        <div className="rp-when"><time className="rp-clock">{clock(t)}<small>PM</small></time><span className="rp-mono rp-status" title="A replay of a sample night, sample data only"><i />Sample night<br />replay</span></div>
        <div key={beat?.at ?? -1} className="rp-now">
          <p className="rp-act"><span className="rp-mono">You</span>{beat?.action ?? 'Walk in'}{beat && FLOW[beat.kind] && <a className="rp-flow" href={'/flow/index.html#' + FLOW[beat.kind]} target="_blank" rel="noopener">See the flow →</a>}</p>
          <p className="rp-feature">{beat?.feature ?? 'Doors open.'}</p>
        </div>
        <div className="rp-stack">
          <p className="rp-mono rp-count">Supabase <b>{order.length}</b>/9</p>
          <ul aria-label="Supabase products added so far">
            {order.map(p => <li key={p} className={beat?.products.includes(p) ? 'on' : ''}><b>{p}</b><small>{PRODUCT_INFO[p]}</small></li>)}
            {PRODUCTS.slice(order.length).map((_, i) => <li key={'e' + i} className="empty" />)}
          </ul>
        </div>
        <div className="rp-scrub" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setT(((e.clientX - r.left) / r.width) * LOOP) }}>
          <span style={{ width: `${(t / LOOP) * 100}%` }} />
          {BEATS.map(b => <i key={b.at} style={{ left: `${(b.at / LOOP) * 100}%` }} />)}
        </div>
      </footer>
    </main>
  )
}
