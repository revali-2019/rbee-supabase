// graph-index: Cron (every 10 s) turns moments into a memory graph.
// graph_jobs -> Gemini Flash {topics, tools, stuck} -> embed each label -> merge look-alikes -> graph_links.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const KEY = Deno.env.get('GEMINI_API_KEY')!
const G = 'https://generativelanguage.googleapis.com/v1beta/models'
const FLASH = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest', 'gemini-2.5-flash-lite']
const EMBED = ['gemini-embedding-2', 'gemini-embedding-001']

class Busy extends Error {}
const busy = (s: number) => s === 429 || s === 503 || s === 500

// try each model in turn; free-tier quotas are per model, so a 429 on one may pass on the next
async function anyModel<T>(models: string[], first: string, f: (m: string) => Promise<T | null>): Promise<[T, string]> {
  let busyErr: Busy | null = null
  for (const m of [first, ...models.filter((x) => x !== first)]) {
    try { const r = await f(m); if (r !== null) return [r, m] } catch (e) { if (e instanceof Busy) busyErr = e; else throw e }
  }
  throw busyErr ?? new Error('no model answered')
}

async function gemini(path: string, body: unknown) {
  let r: Response
  try {
    r = await fetch(`${G}/${path}?key=${KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) })
  } catch (e) { throw new Busy(`${path} ${(e as Error).name}`) }
  if (busy(r.status)) throw new Busy(`${path} ${r.status}`)
  if (!r.ok) return { ok: false as const, status: r.status, text: await r.text() }
  return { ok: true as const, json: await r.json() }
}

let flashModel = FLASH[0], embedModel = EMBED[0]

async function extract(text: string) {
  const prompt = `From this hackathon diary moment, extract short lowercase labels (1-3 words each, e.g. "realtime presence", "supabase storage", "auth"):
- topics: what the person is working on (max 3)
- tools: products, libraries or services used (max 4)
- stuck: things they are stuck on or struggling with (max 2, empty if none)
Return JSON only.

Moment:
${text.slice(0, 4000)}`
  const body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      responseMimeType: 'application/json', temperature: 0.2,
      responseSchema: { type: 'OBJECT', properties: {
        topics: { type: 'ARRAY', items: { type: 'STRING' } },
        tools: { type: 'ARRAY', items: { type: 'STRING' } },
        stuck: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['topics', 'tools', 'stuck'] },
    },
  }
  const [j, m] = await anyModel(FLASH, flashModel, async (m) => {
    const r = await gemini(`${m}:generateContent`, body)
    if (!r.ok) { console.log('flash fail', m, r.status, r.text.slice(0, 200)); return null }
    const t = r.json.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '{}'
    return JSON.parse(t)
  })
  flashModel = m
  const clean = (a: unknown, n: number) => (Array.isArray(a) ? a : []).map((s) => String(s).trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, n)
  return { topics: clean(j.topics, 3), tools: clean(j.tools, 4), stuck: clean(j.stuck, 2) }
}

async function embed(label: string): Promise<number[]> {
  const body = (m: string) => ({ model: `models/${m}`, content: { parts: [{ text: `task: clustering | query: ${label}` }] }, outputDimensionality: 768 })
  const [v, m] = await anyModel(EMBED, embedModel, async (m) => {
    const r = await gemini(`${m}:embedContent`, body(m))
    if (!r.ok) { console.log('embed fail', m, r.status, r.text.slice(0, 200)); return null }
    return (r.json.embedding?.values ?? []) as number[]
  })
  embedModel = m
  const norm = Math.hypot(...v) || 1
  return v.map((x) => x / norm)
}

const keyOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#.]+/g, ' ').trim().replace(/\s+/g, ' ')

async function nodeFor(kind: 'topic' | 'tool', label: string): Promise<number | null> {
  const key = keyOf(label)
  if (!key) return null
  const { data: hit } = await admin.from('graph_nodes').select('id').eq('kind', kind).eq('key', key).maybeSingle()
  if (hit) return hit.id
  const v = await embed(label)
  const vec = `[${v.join(',')}]`
  const { data: near } = await admin.rpc('graph_match_node', { p_kind: kind, p_embedding: vec, p_threshold: 0.9 })
  if (near) return near as number
  const { data: ins, error } = await admin.from('graph_nodes').insert({ kind, key, label, embedding: vec }).select('id').single()
  if (ins) return ins.id
  // raced with another insert: read it back
  console.log('node insert', error?.message)
  const { data: again } = await admin.from('graph_nodes').select('id').eq('kind', kind).eq('key', key).maybeSingle()
  return again?.id ?? null
}

async function handle(job: { msg_id: number; message: { moment_id?: string } }) {
  const id = job.message?.moment_id
  const { data: m } = id ? await admin.from('moments').select('id,user_id,event_id,kind,title,body,transcript,visibility').eq('id', id).maybeSingle() : { data: null }
  if (!m) return 'gone'
  if (m.kind === 'voice' && !m.transcript) return 'no transcript' // re-queued when the transcript lands
  const text = [m.title, m.body, m.transcript].filter(Boolean).join('\n').trim()
  if (!text) return 'empty'
  const t0 = Date.now()
  const x = await extract(`[${m.kind}] ${text}`)
  console.log('extract', m.id, flashModel, Date.now() - t0, 'ms', JSON.stringify(x))
  const rows: Record<string, unknown>[] = []
  const add = async (kind: 'topic' | 'tool', labels: string[], link: string) => {
    for (const l of labels) {
      const node = await nodeFor(kind, l)
      if (node) rows.push({ user_id: m.user_id, node_id: node, kind: link, moment_id: m.id, event_id: m.event_id, visibility: m.visibility })
    }
  }
  await add('topic', x.topics, 'working_on')
  await add('tool', x.tools, 'uses')
  await add('topic', x.stuck, 'stuck_on')
  if (rows.length) {
    const { error } = await admin.from('graph_links').upsert(rows, { onConflict: 'moment_id,node_id,kind', ignoreDuplicates: true })
    if (error) throw new Error(error.message)
  }
  return `${rows.length} links ${JSON.stringify(x)}`
}

async function run(jobs: { msg_id: number; read_ct?: number; message: { moment_id?: string } }[]) {
  console.log('jobs', jobs.map((j) => j.msg_id).join(','))
  const out = await Promise.all(jobs.map(async (job) => {
    try {
      const r = await handle(job)
      await admin.rpc('queue_delete', { q: 'graph_jobs', msg_id: job.msg_id })
      return `${job.msg_id}: ${r}`
    } catch (e) {
      if (e instanceof Busy) return `${job.msg_id}: busy, retry after vt`
      // give up after a few reads so one bad moment cannot clog the queue
      if ((job.read_ct ?? 0) >= 3) await admin.rpc('queue_delete', { q: 'graph_jobs', msg_id: job.msg_id })
      return `${job.msg_id}: error ${(e as Error).message}`
    }
  }))
  if (out.length) console.log(out.join('\n'))
}

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined

Deno.serve(async (req) => {
  const ok = (await admin.rpc('check_cron_secret', { s: req.headers.get('x-cron-secret') ?? '' })).data === true
  if (!ok) return new Response('forbidden', { status: 403 })
  const { data: jobs, error } = await admin.rpc('queue_read', { q: 'graph_jobs', n: 5, vt: 90 })
  if (error) return new Response(error.message, { status: 500 })
  if (!jobs?.length) return Response.json({ jobs: 0 })
  // Cron's caller hangs up quickly: answer now, keep working in the background.
  const work = run(jobs)
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(work); else await work
  return Response.json({ jobs: jobs.length })
})
