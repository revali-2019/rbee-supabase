// ask-ai: answers a question about the caller's own diary.
// Search by meaning: question -> Gemini embedding (768) -> match_moments with the caller's JWT (RLS applies).
// Claude answers only for the AI_FULL_GITHUB login; everyone else gets a basic answer (Gemini Flash, else a template).
// 20 asks per user per hour. Saved in asks (service role) with the voice/photo moments the answer used.
import { createClient } from 'jsr:@supabase/supabase-js@2'

// Pick current Claude models from the API (retired ids 404): newest Sonnet first, then Haiku.
let claudeModels: string[] | null = null
async function pickModels(key: string): Promise<string[]> {
  if (claudeModels) return claudeModels
  try {
    const r = await fetch('https://api.anthropic.com/v1/models?limit=50', { headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' } })
    const ids: string[] = ((await r.json())?.data ?? []).map((m: { id: string }) => m.id)
    const sonnet = ids.filter(i => i.includes('sonnet')), haiku = ids.filter(i => i.includes('haiku'))
    if (sonnet.length || haiku.length) claudeModels = [...sonnet.slice(0, 1), ...haiku.slice(0, 1)]
  } catch (e) { console.error('models list failed', String(e)) }
  return claudeModels ?? ['claude-haiku-4-5']
}

const URL_ = Deno.env.get('SUPABASE_URL')!
const admin = createClient(URL_, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const GKEY = Deno.env.get('GEMINI_API_KEY') ?? ''
const AKEY = Deno.env.get('ANTHROPIC_API_KEY') ?? ''
const FULL = (Deno.env.get('AI_FULL_GITHUB') ?? '').trim().toLowerCase()
const G = 'https://generativelanguage.googleapis.com/v1beta/models'
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

type M = { id: string; kind: string; title: string | null; body: string | null; transcript: string | null; media_path: string | null; created_at: string; similarity?: number }
const t = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })
const txt = (m: M) => [m.title, m.body, m.transcript ? `voice: ${m.transcript}` : ''].filter(Boolean).join(' - ').replace(/\s+/g, ' ').trim()

let embedModel: string | null = null
async function embed(text: string): Promise<number[] | null> {
  for (const m of embedModel ? [embedModel] : ['gemini-embedding-2', 'gemini-embedding-001']) {
    try {
      const r = await fetch(`${G}/${m}:embedContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GKEY },
        body: JSON.stringify({ content: { parts: [{ text: text.slice(0, 8000) }] }, outputDimensionality: 768 }), signal: AbortSignal.timeout(12000),
      })
      if (r.status === 404 || r.status === 400) { console.error('embed', m, r.status); continue }
      if (!r.ok) { console.error('embed', m, r.status, (await r.text()).slice(0, 150)); return null }
      embedModel = m
      return (await r.json()).embedding.values
    } catch (e) { console.error('embed', String(e)); return null }
  }
  return null
}

let flashModel: string | null = null
async function gemini(system: string, user: string): Promise<string | null> {
  for (const m of flashModel ? [flashModel] : ['gemini-3.5-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash']) {
    try {
      const r = await fetch(`${G}/${m}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GKEY },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { temperature: 0.4} }),
        signal: AbortSignal.timeout(30000),
      })
      if (r.status === 404 || r.status === 400) { console.error('flash', m, r.status, (await r.text()).slice(0, 150)); continue }
      if (!r.ok) { console.error('flash', m, r.status); return null }
      flashModel = m
      const j = await r.json()
      const out = ((j.candidates?.[0]?.content?.parts ?? []) as { text?: string }[]).map(p => p.text ?? '').join('').trim()
      if (!out) console.error('flash empty', m, JSON.stringify(j).slice(0, 300))
      return out || null
    } catch (e) { console.error('flash', String(e)); return null }
  }
  return null
}

async function claude(system: string, user: string): Promise<string | null> {
  for (const model of await pickModels(Deno.env.get('ANTHROPIC_API_KEY')!)) {
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST', headers: { 'x-api-key': AKEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: 800, system, messages: [{ role: 'user', content: user }] }), signal: AbortSignal.timeout(45000),
      })
      const j = await r.json()
      if (!r.ok) { console.error('claude', model, r.status, JSON.stringify(j).slice(0, 200)); continue }
      return ((j.content ?? []) as { text?: string }[]).map(c => c.text ?? '').join('').trim() || null
    } catch (e) { console.error('claude', String(e)) }
  }
  return null
}

function template(q: string, recent: M[], hits: M[]): string {
  if (!recent.length && !hits.length) return 'Your diary is empty so far. Add a note, a photo or a voice note, then ask again.'
  const ql = q.toLowerCase()
  const asc = [...recent].reverse()
  if (ql.includes('linkedin') || ql.includes('post')) {
    const hl = asc.filter(m => ['milestone', 'deploy', 'commit', 'note'].includes(m.kind) && txt(m)).slice(-3).map(m => '- ' + txt(m).slice(0, 110))
    return `Tonight I built at Supabase Builder Day NYC and kept a live diary of it.\n\n${recent.length} moments${asc[0] ? ` from ${t(asc[0].created_at)}` : ''}.\n${hl.join('\n')}\n\n#BuilderDay #Supabase`
  }
  const top = (hits.length ? hits : recent).slice(0, 4).filter(txt)
  return `From your diary:\n${top.map(m => `- ${t(m.created_at)} ${m.kind}: ${txt(m).slice(0, 160)}`).join('\n')}`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const auth = req.headers.get('Authorization') ?? ''
  const token = auth.replace(/^Bearer\s+/i, '')
  const user = token ? (await admin.auth.getUser(token)).data.user : null
  if (!user) return json({ error: 'Sign in first' }, 401)

  let body: { question?: string; event_id?: string | null } = {}
  try { body = await req.json() } catch { /* empty */ }
  const question = String(body.question ?? '').trim().slice(0, 500)
  if (!question) return json({ error: 'Ask something' }, 400)
  const eventId = body.event_id || null

  const { count } = await admin.from('asks').select('id', { count: 'exact', head: true })
    .eq('user_id', user.id).gte('created_at', new Date(Date.now() - 3600_000).toISOString())
  if ((count ?? 0) >= 20) return json({ error: 'That is 20 asks this hour. Try again a little later.' }, 429)

  // lazily embed up to 20 of the user's moments that have text but no embedding (voice waits for voice-index)
  const { data: todo } = await admin.from('moments').select('id,kind,title,body,transcript,media_path,created_at')
    .eq('user_id', user.id).is('embedding', null).neq('kind', 'voice').neq('kind', 'checkin').order('created_at', { ascending: false }).limit(20)
  await Promise.all(((todo ?? []) as M[]).filter(m => txt(m)).map(async m => {
    const v = await embed(txt(m))
    if (v) await admin.from('moments').update({ embedding: `[${v.join(',')}]` }).eq('id', m.id)
  }))

  // search by meaning, as the user (RLS)
  const asUser = createClient(URL_, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const qv = await embed(question)
  let hits: M[] = []
  if (qv) {
    const { data, error } = await asUser.rpc('match_moments', { q: `[${qv.join(',')}]`, n: 8 })
    if (error) console.error('match', error.message)
    hits = (data ?? []) as M[]
  }
  let rq = asUser.from('moments').select('id,kind,title,body,transcript,media_path,created_at').eq('user_id', user.id).neq('kind', 'checkin')
  if (eventId) rq = rq.eq('event_id', eventId)
  const { data: rec } = await rq.order('created_at', { ascending: false }).limit(60)
  const recent = (rec ?? []) as M[]

  // one numbered list for the model: best matches first, then the rest of the night
  const best = hits.reduce((b, h) => Math.max(b, h.similarity ?? 0), 0)
  const strong = hits.filter(h => (h.similarity ?? 0) >= 0.55 && (h.similarity ?? 0) >= best - 0.1)
  const seen = new Set<string>(), items: M[] = []
  for (const m of [...strong, ...[...recent].reverse()]) if (!seen.has(m.id) && txt(m)) { seen.add(m.id); items.push(m) }
  const { data: con } = await admin.from('connections').select('other_id,how,created_at').eq('user_id', user.id).limit(30)
  const others = (con ?? []) as { other_id: string; how: string; created_at?: string }[]
  const { data: ppl } = others.length ? await admin.from('profiles').select('id,display_name,github_login').in('id', others.map(c => c.other_id)) : { data: [] }
  const name = new Map(((ppl ?? []) as { id: string; display_name: string | null; github_login: string | null }[]).map(p => [p.id, p.display_name || (p.github_login ? '@' + p.github_login : 'a guest')]))
  for (const c of others) items.push({ id: 'met-' + c.other_id, kind: 'met', title: `Met ${name.get(c.other_id) ?? 'a guest'} (${c.how === 'badge' ? 'scanned badge' : 'held phones together'})`, body: null, transcript: null, media_path: null, created_at: c.created_at ?? new Date().toISOString() })
  const lines = items.slice(0, 80).map((m, i) => `[${i + 1}] ${t(m.created_at)} ${m.kind}: ${txt(m).slice(0, 500)}`)

  const { data: prof } = await admin.from('profiles').select('github_login').eq('id', user.id).maybeSingle()
  const full = !!FULL && String(prof?.github_login ?? '').toLowerCase() === FULL
  const system = 'You help a hackathon builder look back at their own night at Supabase Builder Day NYC. Answer only from their diary ' +
    '(numbered moments; times are New York; the first ones best match the question; voice notes may be in Tamil or another language, ' +
    'with an English gloss). Talk to them as "you" (but write posts in their first person). Be short, warm and concrete. Plain text, no markdown. For a LinkedIn post write 4-7 short lines with 1-2 hashtags; ' +
    'for an X post stay under 260 characters. If the diary does not say, say so. ' +
    'On the very last line write USED: followed by the numbers of the moments you relied on, e.g. USED: 2,5 (or USED: none).'
  const prompt = `My diary:\n${lines.join('\n') || '(empty)'}\n\nQuestion: ${question}`

  let mode: 'claude' | 'basic' = full ? 'claude' : 'basic'
  let raw = full && items.length ? await claude(system, prompt) : null
  if (!raw && items.length) { if (full) mode = 'basic'; raw = await gemini(system, prompt) }
  let answer = '', used: M[] = []
  if (raw) {
    const mm = raw.match(/\n?\s*USED:\s*([^\n]*)\s*$/i)
    answer = (mm ? raw.slice(0, mm.index) : raw).trim()
    const nums = mm ? (mm[1].match(/\d+/g) ?? []).map(Number) : []
    used = nums.map(n => items[n - 1]).filter(Boolean)
    if (!mm) used = strong
  } else {
    answer = template(question, recent, strong)
    used = strong.slice(0, 4)
  }
  const clips = used.filter(m => (m.kind === 'voice' || m.kind === 'photo') && m.media_path)
    .map(m => ({ id: m.id, kind: m.kind, media_path: m.media_path, transcript: m.transcript, created_at: m.created_at }))

  const { data: row, error } = await admin.from('asks').insert({ user_id: user.id, event_id: eventId, question, answer, mode, clips }).select().single()
  if (error) { console.error('save', error.message); return json({ error: error.message }, 500) }
  return json(row)
})
