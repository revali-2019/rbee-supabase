// Diary-only line icons (24px, 1.8 stroke) and kind labels.
import type { Moment } from '../../lib/supabase'

export type Kind = Moment['kind']

const K: Record<string, string> = {
  note: 'M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h6',
  milestone: 'M5 21V4M5 4h11l-2 4 2 4H5',
  prompt: 'M4 5h16v11H9l-5 4zM8 9l2 2-2 2M12 13h4',
  photo: 'M4 7h3l2-3h6l2 3h3v12H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  voice: 'M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5 11a7 7 0 0 0 14 0M12 18v3',
  commit: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 12h6M15 12h6',
  deploy: 'M12 3l9 16H3z',
  checkin: 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  chev: 'M6 9l6 6 6-6',
  pause: 'M8 5v14M16 5v14',
  play: 'M7 4l13 8-13 8z',
  stop: 'M6 6h12v12H6z',
  share: 'M12 3v12M7 8l5-5 5 5M5 13v7h14v-7',
  sparkle: 'M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z',
  repo: 'M6 3h12v18l-6-4-6 4z',
  lock: 'M6 11h12v10H6zM8 11V7a4 4 0 0 1 8 0v4',
  group: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.6-3.5 3.3-5.5 6.5-5.5s5.9 2 6.5 5.5M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.8c2 .7 3.2 2.5 3.5 5.2',
}

export function KIcon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={K[name] ?? K.note} /></svg>
  )
}

export const KIND_LABEL: Record<string, string> = {
  note: 'note', milestone: 'milestone', prompt: 'prompt', photo: 'photo', voice: 'voice',
  commit: 'commit', deploy: 'deploy', checkin: 'check-in',
}

export const isPaused = () => localStorage.getItem('diary.paused') === '1'
export function setPaused(p: boolean) {
  if (p) localStorage.setItem('diary.paused', '1'); else localStorage.removeItem('diary.paused')
  window.dispatchEvent(new Event('diary:paused'))
}

export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** Tiny symmetric pixel face from a seed (fallback when there is no photo). */
export function Face({ seed, url, size = 40 }: { seed: string; url?: string | null; size?: number }) {
  if (url) return <img className="dface" src={url} width={size} height={size} alt="" />
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const cells: [number, number][] = []
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) {
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    if ((h >>> 7) & 1) { cells.push([x, y]); if (x < 2) cells.push([4 - x, y]) }
  }
  const hue = Math.abs(h) % 360
  return (
    <svg className="dface" width={size} height={size} viewBox="-1 -1 7 7" aria-hidden="true">
      <rect x="-1" y="-1" width="7" height="7" fill={`hsl(${hue} 60% 92%)`} />
      {cells.map(([x, y], i) => <rect key={i} x={x} y={y} width="1" height="1" fill={`hsl(${hue} 55% 42%)`} />)}
    </svg>
  )
}
