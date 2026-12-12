// Sample night: an event everyone can open, built into the app. Sample data only, no database calls.
import type { EventRow, Moment } from './supabase'
import type { Story } from '../tabs/diary/Memory'

export const SAMPLE_ID = 'sample'
export const SAMPLE_CODE = 'SAMPLE'
export const isSample = (e: { id: string } | null | undefined) => e?.id === SAMPLE_ID
export const SAMPLE_REPO = 'sample-org/demo-app'

const min = 60_000
// The sample night started 80 minutes ago and ends in 10, so every part of the app has something to show.
const start = () => Math.floor((Date.now() - 80 * min) / min) * min

export function sampleEvent(): EventRow {
  const s = start()
  return {
    id: SAMPLE_ID, code: SAMPLE_CODE, name: 'Sample night', venue: 'Sample venue',
    starts_at: new Date(s).toISOString(), ends_at: new Date(s + 90 * min).toISOString(),
    host_id: null, clock_started_at: null,
  }
}

type Seed = [number, Moment['kind'], string, string | null, Partial<Moment>?]
const SEEDS: Seed[] = [
  [0, 'checkin', 'Checked in to Sample night', null],
  [3, 'note', 'Idea: a diary that writes itself while I build', 'Phone first. Notes, photos, voice, commits in one timeline.'],
  [9, 'photo', 'The plan on the whiteboard', null, { media_path: '/sample/photo-2.svg', media_type: 'image/svg+xml' }],
  [14, 'commit', 'Set up the app and the database', null, { sha: 'a1b2c3d4e5f6', url: 'https://github.com/' + SAMPLE_REPO }],
  [21, 'prompt', 'Asked Claude for the schema', 'Make tables for moments and events, with row level security on every table.'],
  [28, 'voice', 'Voice note', null, { transcript: 'Stuck on the realtime filter for ten minutes. It works now: filter by my own user id.' }],
  [33, 'commit', 'Timeline updates live', null, { sha: 'b2c3d4e5f6a1', url: 'https://github.com/' + SAMPLE_REPO }],
  [41, 'milestone', 'First deploy is live', 'Opened it on my phone. It works.'],
  [44, 'photo', 'First deploy on the laptop', null, { media_path: '/sample/photo-1.svg', media_type: 'image/svg+xml' }],
  [52, 'commit', 'Voice notes get a transcript', null, { sha: 'c3d4e5f6a1b2', url: 'https://github.com/' + SAMPLE_REPO }],
  [61, 'note', 'Met two builders at the next table', 'Swapped badges. Both building with Realtime.'],
  [70, 'milestone', 'Memory card works', 'One tap turns the night into a story to share.'],
  [76, 'photo', 'Demo on stage', null, { media_path: '/sample/photo-3.svg', media_type: 'image/svg+xml' }],
]

export function sampleMoments(): Moment[] {
  const s = start()
  return SEEDS.map(([m, kind, title, body, extra], i) => ({
    id: 'sample-' + i, user_id: SAMPLE_ID, event_id: SAMPLE_ID, kind, title, body,
    media_path: null, media_type: null, sha: null, url: null, transcript: null,
    visibility: 'event' as const, created_at: new Date(s + m * min).toISOString(), ...extra,
  })).reverse()
}

export const SAMPLE_PEOPLE = [
  { id: 'sample-p1', name: 'Alex (sample)', face_seed: 'sample-alex' },
  { id: 'sample-p2', name: 'Jordan (sample)', face_seed: 'sample-jordan' },
  { id: 'sample-p3', name: 'Sam (sample)', face_seed: 'sample-sam' },
]

/** A story made on the phone from moments (guests, and the sample night). */
export function localStory(moments: Moment[], eventName: string, people = 0): Story {
  const own = moments.filter(m => m.kind !== 'checkin')
  const n = (k: string) => own.filter(m => m.kind === k).length
  const ms = own.filter(m => m.kind === 'milestone' || m.kind === 'commit')
  const first = [...own].reverse()[0]
  const last = own[0]
  const lines = [
    first ? `It started with "${first.title}".` : 'The night started with an empty page.',
    ms.length ? `Shipped ${ms.length} thing${ms.length === 1 ? '' : 's'}, starting with "${[...ms].reverse()[0].title}".` : `Wrote down ${own.length} moment${own.length === 1 ? '' : 's'}.`,
    n('voice') || n('photo') ? `Kept ${n('photo')} photo${n('photo') === 1 ? '' : 's'} and ${n('voice')} voice note${n('voice') === 1 ? '' : 's'} along the way.` : 'Every step is in the diary.',
    last ? `It ended with "${last.title}".` : 'More to come next time.',
  ]
  return {
    title: ms.length ? 'A night of shipping' : 'My hackathon night',
    lines,
    counts: { commits: n('commit'), photos: n('photo'), voice: n('voice'), people },
    top_moments: own.slice(0, 6).map(m => ({ kind: m.kind, title: m.title ?? '', at: m.created_at })),
    built_with_claude: false,
    event_name: eventName,
  }
}
