// voice-index: Cron every 15 s (x-cron-secret). Reads voice_jobs, transcribes the audio with Gemini Flash
// (original language kept, English gloss in brackets), saves moments.transcript + embedding (768).
// 429/503/timeouts leave the job in the queue: it comes back after the 90 s visibility timeout.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
const GKEY = Deno.env.get('GEMINI_API_KEY')!
const G = 'https://generativelanguage.googleapis.com/v1beta/models'
const FLASH = ['gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.5-flash']
const EMBED = ['gemini-embedding-2', 'gemini-embedding-001']
const J = { 'Content-Type': 'application/json' }
class Busy extends Error {}

async function gpost(url: string, body: unknown, ms: number) {
  const r = await fetch(url, { method: 'POST', headers: { ...J, 'x-goog-api-key': GKEY }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) })
  if (r.status === 429 || r.status === 503) throw new Busy(`gemini ${r.status}`)
  return r
}

let embedModel: string | null = null
async function embed(text: string): Promise<number[]> {
  for (const m of embedModel ? [embedModel] : EMBED) {
    const r = await gpost(`${G}/${m}:embedContent`, { content: { parts: [{ text: text.slice(0, 8000) }] }, outputDimensionality: 768 }, 20000)
    if (r.status === 404 || r.status === 400) { console.error('embed', m, r.status, (await r.text()).slice(0, 150)); continue }
    if (!r.ok) throw new Error(`embed ${r.status} ${(await r.text()).slice(0, 200)}`)
    embedModel = m
    return (await r.json()).embedding.values
  }
  throw new Error('no embedding model')
}

function mime(path: string, type: string | null, blobType: string) {
  const t = (type || blobType || '').toLowerCase(), p = path.toLowerCase()
  if (t.includes('webm') || p.endsWith('.webm')) return 'audio/webm'
  if (t.includes('ogg') || p.endsWith('.ogg')) return 'audio/ogg'
  if (t.includes('mpeg') || p.endsWith('.mp3')) return 'audio/mp3'
  if (t.includes('wav') || p.endsWith('.wav')) return 'audio/wav'
  return 'audio/m4a' // iPhone audio/mp4
}
function b64(buf: ArrayBuffer) {
  const u = new Uint8Array(buf); let s = ''
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
  return btoa(s)
}

let flashModel: string | null = null
async function transcribe(path: string, type: string | null) {
  const { data, error } = await admin.storage.from('voice').download(path)
  if (error || !data) throw new Error('download ' + (error?.message ?? 'none'))
  const audio = { inline_data: { mime_type: mime(path, type, data.type), data: b64(await data.arrayBuffer()) } }
  const prompt = 'Transcribe this hackathon voice note verbatim, in its original language and script (Tamil stays in Tamil script, ' +
    'do not translate the transcript). If it is not English, add an English translation after it in square brackets: [English: ...]. ' +
    'Reply with the transcript only, no other words. If there is no speech, reply (no speech).'
  const body = { contents: [{ parts: [{ text: prompt }, audio] }], generationConfig: { temperature: 0 } }
  // Free-tier quotas are per model: on 429/503 move on to the next model.
  const order = flashModel ? [flashModel, ...FLASH.filter(x => x !== flashModel)] : FLASH
  let busy = false
  for (const m of order) {
    let r: Response
    try { r = await gpost(`${G}/${m}:generateContent`, body, 60000) }
    catch (e) { if (e instanceof Busy || (e as Error).name === 'TimeoutError') { console.error('flash busy', m, (e as Error).message); busy = true; continue } throw e }
    if (r.status === 404 || r.status === 400) { console.error('flash', m, r.status, (await r.text()).slice(0, 150)); continue }
    if (!r.ok) throw new Error(`flash ${m} ${r.status} ${(await r.text()).slice(0, 200)}`)
    flashModel = m
    console.log('transcribed with', m)
    const j = await r.json()
    return ((j.candidates?.[0]?.content?.parts ?? []) as { text?: string }[]).map(p => p.text ?? '').join('').trim()
  }
  if (busy) throw new Busy('all flash models busy')
  throw new Error('no flash model')
}

type Job = { msg_id: number; message: { moment_id?: string } }
async function handle(job: Job) {
  const id = job.message?.moment_id
  const done = () => admin.rpc('queue_delete', { q: 'voice_jobs', msg_id: job.msg_id })
  if (!id) { await done(); return { ok: 'bad job' } }
  const { data: m } = await admin.from('moments').select('id,kind,title,media_path,media_type,transcript').eq('id', id).maybeSingle()
  if (!m || !m.media_path) { await done(); return { id, ok: 'gone' } }
  const transcript = m.transcript || await transcribe(m.media_path, m.media_type) || '(no speech)'
  const vec = await embed([m.title, transcript].filter(Boolean).join('\n'))
  const { error } = await admin.from('moments').update({ transcript, embedding: `[${vec.join(',')}]` }).eq('id', id)
  if (error) throw new Error('update ' + error.message)
  await done()
  return { id, ok: true, chars: transcript.length }
}

Deno.serve(async (req) => {
  const s = req.headers.get('x-cron-secret') ?? ''
  const ok = s ? (await admin.rpc('check_cron_secret', { s })).data === true : false
  if (!ok) return new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401, headers: J })
  const { data: jobs, error } = await admin.rpc('queue_read', { q: 'voice_jobs', n: 3, vt: 90 })
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500, headers: J })
  const out = await Promise.all(((jobs ?? []) as Job[]).map(async j => {
    try { return await handle(j) } catch (e) {
      console.error('job', j.msg_id, String(e)) // left in the queue: retried after the visibility timeout
      return { id: j.message?.moment_id, err: String(e).slice(0, 200) }
    }
  }))
  return new Response(JSON.stringify({ done: out }), { headers: J })
})
