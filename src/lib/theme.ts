import { useEffect, useState } from 'react'

export type ThemeMode = 'auto' | 'light' | 'dark'
export const ACCENTS = [
  { id: 'aurora', name: 'Aurora', a1: ['#0e7490', '#4fd6f0'], a2: ['#9333ea', '#b44ce6'] },
  { id: 'sunset', name: 'Sunset', a1: ['#ea580c', '#fb923c'], a2: ['#db2777', '#f472b6'] },
  { id: 'forest', name: 'Forest', a1: ['#15803d', '#4ade80'], a2: ['#0369a1', '#38bdf8'] },
  { id: 'gold', name: 'Gold', a1: ['#b45309', '#fbbf24'], a2: ['#dc2626', '#f87171'] },
  { id: 'rose', name: 'Rose', a1: ['#e11d48', '#fb7185'], a2: ['#7c3aed', '#a78bfa'] },
] as const

const dark = () => window.matchMedia('(prefers-color-scheme: dark)').matches

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(() => (localStorage.getItem('diary.theme') as ThemeMode) || 'auto')
  const [accent, setAccent] = useState<string>(() => localStorage.getItem('diary.accent') || 'aurora')

  useEffect(() => {
    const apply = () => {
      const isDark = mode === 'dark' || (mode === 'auto' && dark())
      const root = document.documentElement
      root.dataset.theme = isDark ? 'dark' : 'light'
      const a = ACCENTS.find(x => x.id === accent) ?? ACCENTS[0]
      root.style.setProperty('--a1', a.a1[isDark ? 1 : 0])
      root.style.setProperty('--a2', a.a2[isDark ? 1 : 0])
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', isDark ? '#0b0e17' : '#f4f6fb')
    }
    apply()
    localStorage.setItem('diary.theme', mode)
    localStorage.setItem('diary.accent', accent)
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [mode, accent])

  const cycle = () => setMode(m => (m === 'auto' ? 'light' : m === 'light' ? 'dark' : 'auto'))
  return { mode, cycle, accent, setAccent }
}
