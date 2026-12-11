// make-memory: user-called. Builds the user's story of an event from their moments and saves it in memories.
// Claude writes the story only for AI_FULL_GITHUB; everyone else gets a template story.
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

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type M = { kind: string; title: string | null; body: string | null; transcript: string | null; created_at: string; sha: string | null }
const RANK: Record<string, number> = { milestone: 0, deploy: 1, photo: 2, prompt: 3, voice: 4, note: 5, commit: 6 }

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u, error: ue } = await admin.auth.getUser(token)
    if (ue || !u.user) return json({ error: 'Sign in first' }, 401)
    const uid = u.user.id

    const { event_id } = await req.json().catch(() => ({}))
    if (!event_id) return json({ error: 'event_id needed' }, 400)
    const { data: mem } = await admin.from('event_members').select('joined_at').eq('event_id', event_id).eq('user_id', uid).maybeSingle()
    if (!mem) return json({ error: 'Check in to this event first' }, 403)

    const [{ data: ev }, { data: prof }, { data: ms }, { count: people }] = await Promise.all([
      admin.from('events').select('name, starts_at, ends_at').eq('id', event_id).single(),
      admin.from('profiles').select('display_name, github_login').eq('id', uid).maybeSingle(),
      admin.from('moments').select('kind, title, body, transcript, created_at, sha').eq('user_id', uid)
        .or(`event_id.eq.${event_id},and(event_id.is.null,created_at.gte.${new Date(new Date(mem.joined_at).getTime() - 3600e3).toISOString()})`)
        .order('created_at').limit(500),
      admin.from('connections').select('other_id', { count: 'exact', head: true }).eq('user_id', uid).eq('event_id', event_id),
    ])
    const windowStart = ev?.starts_at ? new Date(ev.starts_at).getTime() - 2 * 3600e3 : 0
    const moments = ((ms ?? []) as M[]).filter(m => m.kind !== 'checkin' && new Date(m.created_at).getTime() >= windowStart)
    if (!moments.length) return json({ error: 'Add a moment first' }, 400)

    const n = (k: string) => moments.filter(m => m.kind === k).length
    const counts = {
      moments: moments.length, commits: n('commit'), deploys: n('deploy'), photos: n('photo'), voice: n('voice'),
      notes: n('note'), milestones: n('milestone'), prompts: n('prompt'), people: people ?? 0,
    }
    const label = (m: M) => (m.title || m.transcript || m.body || m.kind).slice(0, 90)
    let top_moments = [...moments].sort((a, b) => (RANK[a.kind] ?? 9) - (RANK[b.kind] ?? 9) || +new Date(b.created_at) - +new Date(a.created_at))
      .slice(0, 5).map(m => ({ kind: m.kind, title: label(m), at: m.created_at }))
    const first = moments[0], last = moments[moments.length - 1]
    const t = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' })
    const eventName = ev?.name ?? 'the hackathon'
    const who = prof?.github_login ? '@' + prof.github_login : prof?.display_name || 'A guest builder'

    // Template story (everyone)
    const ms0 = moments.filter(m => m.kind === 'milestone')
    let title = ms0.length ? `The night I shipped: ${label(ms0[ms0.length - 1])}` : `My night at ${eventName}`
    let lines = [
      `Started at ${t(first.created_at)} with “${label(first)}”.`,
      `${counts.moments} moment${counts.moments === 1 ? '' : 's'} in all${counts.commits ? `, ${counts.commits} commit${counts.commits === 1 ? '' : 's'}` : ''}${counts.photos ? `, ${counts.photos} photo${counts.photos === 1 ? '' : 's'}` : ''}${counts.voice ? `, ${counts.voice} voice note${counts.voice === 1 ? '' : 's'}` : ''}.`,
      counts.people ? `Met ${counts.people} builder${counts.people === 1 ? '' : 's'} along the way.` : `Heads down most of the night.`,
    ]
    if (moments.length > 1) lines.push(`Last word at ${t(last.created_at)}: “${label(last)}”.`)
    let built_with_claude = false

    const full = Deno.env.get('AI_FULL_GITHUB')
    const key = Deno.env.get('ANTHROPIC_API_KEY')
    if (key && full && prof?.github_login && prof.github_login.toLowerCase() === full.toLowerCase()) {
      try {
        const line = (m: M) => {
          let x = `${t(m.created_at)} [${m.kind}] ${label(m)}`
          if (m.kind === 'voice' && m.transcript) x += ` — said: "${m.transcript.slice(0, 300)}"`
          else if (m.body && m.body !== m.title) x += ` — ${m.body.split('\n')[0].slice(0, 160)}`
          return x
        }
        const diary = moments.slice(-90).map(line).join('\n')
        const facts = `Counts: ${counts.commits} commits, ${counts.photos} photos, ${counts.voice} voice notes, ${counts.notes + counts.milestones + counts.prompts} notes/milestones/prompts, met ${counts.people} people.`
        const system = 'You write a vivid, warm, first-person recap of ONE hackathon night from a builder\'s diary, for a shareable memory card. ' +
          'Use only facts in the diary (commit messages show what was built; voice notes show the mood). Name concrete things that were built. ' +
          'Never name or describe other people (no names, no headcounts); the builder is the only person in the story. No hashtags, no emojis. ' +
          'Reply with JSON only: {"title": string (max 8 words, punchy), "lines": [4 sentences, each under 22 words: the start, what got built, the hardest or proudest moment, how it ended], ' +
          '"highlights": [3 to 5 items, each under 9 words, concrete things built or shipped tonight, from the commits]}.'
        for (const model of await pickModels(key)) {
          try {
            const r = await fetch('https://api.anthropic.com/v1/messages', {
              method: 'POST',
              headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
              body: JSON.stringify({ model, max_tokens: 600, system, messages: [{ role: 'user', content: `Event: ${eventName}\n${facts}\nDiary (time [kind] text):\n${diary}` }] }),
              signal: AbortSignal.timeout(40000),
            })
            const out = await r.json()
            if (!r.ok) { console.error('claude', model, r.status, JSON.stringify(out).slice(0, 200)); continue }
            const text: string = (out?.content ?? []).map((c: { text?: string }) => c.text ?? '').join('')
            const a = text.indexOf('{'), b = text.lastIndexOf('}')
            if (a < 0 || b <= a) { console.error('claude no json', model, text.slice(0, 200)); continue }
            const j = JSON.parse(text.slice(a, b + 1))
            if (j.title && Array.isArray(j.lines) && j.lines.length) {
              title = String(j.title); lines = j.lines.slice(0, 4).map(String); built_with_claude = true
              if (Array.isArray(j.highlights) && j.highlights.length)
                top_moments = j.highlights.slice(0, 5).map((h: unknown) => ({ kind: 'milestone', title: String(h).slice(0, 80), at: last.created_at }))
              break
            }
          } catch (e) { console.error('claude try failed', model, String(e)) }
        }
      } catch (e) { console.error('claude failed, using template', e) }
    }

    const story = { title, lines, counts, top_moments, built_with_claude, event_name: eventName, who }
    const { data: row, error } = await admin.from('memories').insert({ user_id: uid, event_id, story }).select().single()
    if (error) return json({ error: error.message }, 500)
    return json({ id: row.id, story })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
