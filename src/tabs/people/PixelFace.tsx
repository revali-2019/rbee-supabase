// Deterministic 8x8 symmetric pixel face from a seed, in the accent colors.
function hash(s: string) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}
export function PixelFace({ seed, size = 64 }: { seed: string; size?: number }) {
  let h = hash(seed || 'guest')
  const next = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0; return h }
  const cells: { x: number; y: number; c: number }[] = []
  for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) {
    const r = next() % 100
    if (r < 55) { const c = r % 3; cells.push({ x, y, c }, { x: 7 - x, y, c }) }
  }
  const fills = ['var(--a1)', 'var(--a2)', 'color-mix(in srgb, var(--a1) 50%, var(--a2))']
  return (
    <svg className="pp-pface" width={size} height={size} viewBox="0 0 8 8" shapeRendering="crispEdges" aria-hidden="true">
      <rect width="8" height="8" fill="var(--bg)" />
      {cells.map((p, i) => <rect key={i} x={p.x} y={p.y} width="1" height="1" style={{ fill: fills[p.c] }} />)}
    </svg>
  )
}
export function Face({ p, size = 64 }: { p: { avatar_url?: string | null; face_seed?: string | null; id?: string } | null; size?: number }) {
  if (p?.avatar_url) return <img className="pp-pface" src={p.avatar_url} width={size} height={size} alt="" />
  return <PixelFace seed={p?.face_seed ?? p?.id ?? 'guest'} size={size} />
}
