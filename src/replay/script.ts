// The sample night, replayed: 90 minutes of a hackathon in about 40 seconds, then the memory story and a call to action
// (one loop is about 52 s). Sample data only.
// Each beat is one thing the app does, with the Supabase product doing it.

export type Product = 'Auth' | 'Postgres' | 'Realtime' | 'Storage' | 'Edge Functions' | 'Cron' | 'Queues' | 'pgvector' | 'Vault'
export const PRODUCTS: Product[] = ['Auth', 'Postgres', 'Realtime', 'Storage', 'Edge Functions', 'Cron', 'Queues', 'pgvector', 'Vault']

// What each product does here, shown the first time it joins the stack.
export const PRODUCT_INFO: Record<Product, string> = {
  Auth: 'guest sign-in', Postgres: 'moments + RLS', Realtime: 'live room', Storage: 'private photos',
  'Edge Functions': 'server code', Cron: 'polls GitHub', Vault: 'cron secret', Queues: 'voice jobs', pgvector: 'search by meaning',
}

export type Screen = 'team' | 'checkin' | 'note' | 'camera' | 'push' | 'voice' | 'milestone' | 'ask' | 'hold' | 'together' | 'graph' | 'memory'

export type Fx = 'team' | 'arrive' | 'chip' | 'flash' | 'voice' | 'deploy' | 'ask' | 'connect' | 'together' | 'graph' | 'wrapped'

export interface Beat {
  at: number // minute of the night (0 = 6:00 PM); the loop runs SPEED night minutes per real second
  kind: 'team' | 'checkin' | 'note' | 'photo' | 'commit' | 'prompt' | 'voice' | 'milestone' | 'ask' | 'people' | 'together' | 'graph' | 'memory'
  title: string
  body?: string
  feature: string // caption: what the app is doing
  products: Product[]
  fx: Fx
  action: string // what you do
  screen: Screen // what the phone shows while you do it
  diary?: boolean // shows up as a moment on the phone
  img?: string // sample photo
}

export const LOOP = 125 // night minutes: the night (0-86), the memory story (88-112), "Try it now" (112-122), a fade back to the start
export const STORY = [88, 112] // the memory: five story slides
export const INVITE = [112, 122] // the closing call to action
export const SPEED = 2.4 // night minutes per real second: the whole night in 40 s
export const OVERLAY = 3.5 // night minutes the phone shows the action before the moment lands
export const NIGHT_START = 18 * 60 // 6:00 PM

export const BEATS: Beat[] = [
  { at: 0, action: 'Open the app as a guest', screen: 'checkin', kind: 'checkin', title: 'Checked in to Sample night', feature: 'Guest sign-in, no account. The room fills up live.', products: ['Auth', 'Realtime'], fx: 'arrive', diary: true },
  { at: 5, action: 'Tap + and jot an idea', screen: 'note', kind: 'note', title: 'Idea: a diary that writes itself', body: 'Phone first. Notes, photos, voice and commits in one timeline.', feature: 'One tap on the Moment button saves a note.', products: ['Postgres'], fx: 'chip', diary: true },
  { at: 11, action: 'Snap the whiteboard', screen: 'camera', kind: 'photo', title: 'The plan on the whiteboard', img: '/replay/whiteboard.svg', feature: 'Photos go to a private bucket. Only you can read them.', products: ['Storage'], fx: 'flash', diary: true },
  { at: 16, action: 'git push', screen: 'push', kind: 'commit', title: 'Set up the app and the database', body: 'a1b2c3d', feature: 'Commits arrive by themselves from your repo.', products: ['Cron', 'Edge Functions', 'Vault'], fx: 'chip', diary: true },
  { at: 22, action: 'Prompt Claude', screen: 'push', kind: 'prompt', title: 'Asked Claude for the schema', body: 'Tables for moments and events, RLS on every table.', feature: 'Prompts you send Claude are kept too.', products: ['Postgres'], fx: 'chip', diary: true },
  { at: 28, action: 'Hold to talk', screen: 'voice', kind: 'voice', title: 'Voice note', body: 'The live timeline works! Every phone updates the second I save.', feature: 'Speak in any language: English, Italian, French, Tamil… A transcript lands seconds later.', products: ['Queues', 'Edge Functions'], fx: 'voice', diary: true },
  { at: 35, action: 'git push', screen: 'push', kind: 'commit', title: 'Timeline updates live', body: 'b2c3d4e', feature: 'Every phone sees new moments the second they land.', products: ['Realtime'], fx: 'chip', diary: true },
  { at: 41, action: 'Mark a milestone', screen: 'milestone', kind: 'milestone', title: 'First deploy is live', body: 'Opened it on my phone. Friends tried it too.', feature: 'Milestones mark the turning points of the night.', products: ['Postgres', 'Realtime'], fx: 'deploy', diary: true },
  { at: 47, action: 'git push, pairing with Sam', screen: 'team', kind: 'team', title: 'Built with Sam (sample)', body: 'Co-author on your commit. Added to People.', feature: 'Same repo, same night: you are connected. Co-authors join your People as "Built with".', products: ['Cron', 'Edge Functions', 'Postgres'], fx: 'team', diary: true },
  { at: 52, action: 'Ask AI about your night', screen: 'ask', kind: 'ask', title: 'When did the live part start working?', body: 'At 6:28. Your voice note: the live timeline works on every phone.', feature: 'Answers cite your own moments. Search works by meaning.', products: ['pgvector', 'Edge Functions'], fx: 'ask' },
  { at: 57, action: "Scan Jordan's Meet badge", screen: 'hold', kind: 'people', title: 'Met Jordan (sample)', body: 'Building live chat for events. Saved with LinkedIn.', feature: 'Saved to People with their LinkedIn and GitHub. No typing.', products: ['Realtime'], fx: 'connect', diary: true },
  { at: 63, action: 'Hold together, let go together', screen: 'together', kind: 'together', title: 'You made connections with Alex, Maya and Lee (sample)', body: 'Held together at 7:06. All in People.', feature: 'Everyone holds, everyone lets go: Realtime sees who is holding, Postgres pairs you all.', products: ['Realtime', 'Postgres'], fx: 'together', diary: true },
  { at: 73, action: 'Open your memory graph', screen: 'graph', kind: 'graph', title: 'Memory graph: Realtime, RLS, voice', body: '2 people here are working on Realtime too.', feature: 'Moments linked by topic. Find people on the same thing.', products: ['pgvector', 'Queues', 'Cron'], fx: 'graph' },
  { at: 79, action: 'Snap the demo', screen: 'camera', kind: 'photo', title: 'Demo on stage', img: '/replay/demo.svg', feature: 'The big moment, kept.', products: ['Storage'], fx: 'flash', diary: true },
  { at: 86, action: 'Tap Make my memory', screen: 'memory', kind: 'memory', title: 'A night of shipping', feature: 'One tap turns the night into a story to share.', products: ['Edge Functions', 'Storage'], fx: 'wrapped' },
]

export const clock = (t: number) => {
  const m = NIGHT_START + Math.min(90, Math.floor(t))
  const h = Math.floor(m / 60) % 12 || 12
  return `${h}:${String(m % 60).padStart(2, '0')}`
}
