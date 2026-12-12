// Friendly cartoon heads for sample people (like a GitHub avatar), drawn in code. Sample people only.
const LOOKS: Record<string, { skin: string; hair: string; bg: string; style: 'short' | 'bun' | 'curly' | 'cap'; glasses?: boolean }> = {
  jordan: { skin: '#8D5524', hair: '#1f1f24', bg: '#fbcfe8', style: 'curly' },
  sam: { skin: '#E0AC69', hair: '#7c2d12', bg: '#bbf7d0', style: 'bun', glasses: true },
  alex: { skin: '#F5D0B5', hair: '#f59e0b', bg: '#bae6fd', style: 'short' },
  maya: { skin: '#C68642', hair: '#3b0764', bg: '#fde68a', style: 'bun' },
  you: { skin: '#EAB68C', hair: '#27272a', bg: '#ddd6fe', style: 'cap' },
}

export function CharHead({ who, size = 40 }: { who: keyof typeof LOOKS; size?: number }) {
  const l = LOOKS[who]
  return (
    <svg className="char-head" width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="10" fill={l.bg} />
      <path d="M8 40c1-8 6-11 12-11s11 3 12 11z" fill={who === 'you' ? '#9333ea' : '#475569'} />
      <rect x="17" y="24" width="6" height="6" rx="2" fill={l.skin} />
      {l.style === 'bun' && <circle cx="20" cy="7" r="5" fill={l.hair} />}
      {l.style === 'curly' && <g fill={l.hair}>{[[11, 14], [15, 9], [20, 7.5], [25, 9], [29, 14], [10, 19], [30, 19]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="5" />)}</g>}
      <ellipse cx="20" cy="18" rx="9" ry="10" fill={l.skin} />
      {l.style === 'short' && <path d="M11 16c0-7 4-9 9-9s9 2 9 9c-3-3-6-4-9-4s-6 1-9 4z" fill={l.hair} />}
      {l.style === 'bun' && <path d="M11 17c0-6 4-9 9-9s9 3 9 9c-2-2-5-4-9-4s-7 2-9 4z" fill={l.hair} />}
      {l.style === 'cap' && <><path d="M10.5 15c0-6 4-8.5 9.5-8.5s9.5 2.5 9.5 8.5z" fill="#27272a" /><path d="M20 13.5h12c0 1.6-1 2.3-3 2.3h-9z" fill="#27272a" /></>}
      <circle cx="16.5" cy="18.5" r="1.3" fill="#1f1f24" /><circle cx="23.5" cy="18.5" r="1.3" fill="#1f1f24" />
      {l.glasses && <g fill="none" stroke="#1f1f24" strokeWidth="1"><circle cx="16.5" cy="18.5" r="3" /><circle cx="23.5" cy="18.5" r="3" /><path d="M19.5 18.5h1" /></g>}
      <path d="M16.5 22.5q3.5 3 7 0" fill="none" stroke="#1f1f24" strokeWidth="1.3" strokeLinecap="round" />
      <circle cx="14" cy="21.5" r="1.4" fill="#f43f5e" opacity=".25" /><circle cx="26" cy="21.5" r="1.4" fill="#f43f5e" opacity=".25" />
    </svg>
  )
}
