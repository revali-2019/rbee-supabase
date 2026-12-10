// github-sync: pull today's commits (America/New_York) into moments from each linked public repo,
// and, for users signed in with GitHub, from ALL their public repos pushed today (their own commits only).
// Called by Cron every minute (header x-cron-secret) or by a signed-in user (Bearer JWT) to sync just their repo.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})
const GH = Deno.env.get('GITHUB_TOKEN')
const ghHeaders = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'hackathon-diary',
  'X-GitHub-Api-Version': '2022-11-28',
  ...(GH ? { Authorization: `Bearer ${GH}` } : {}),
}

/** Public repos of a GitHub login pushed since `since` (owned or contributed: /users/:login/repos lists owned + member). */
async function pushedRepos(login: string, since: string): Promise<string[]> {
  if (!/^[A-Za-z0-9-]{1,39}$/.test(login)) return []
  const res = await fetch(`https://api.github.com/users/${login}/repos?type=all&sort=pushed&direction=desc&per_page=20`, { headers: ghHeaders })
  if (!res.ok) return []
  const list = (await res.json()) as { full_name: string; pushed_at: string; private: boolean }[]
  return list.filter(r => !r.private && r.pushed_at >= since).slice(0, 8).map(r => r.full_name)
}

/** Repos to sync: linked repos + every public repo pushed today by users signed in with GitHub. */
async function collect(linked: Repo[], userIds: string[] | null, since: string): Promise<Repo[]> {
  let q = admin.from('profiles').select('id, github_login').not('github_login', 'is', null)
  if (userIds) q = q.in('id', userIds)
  const { data: gh } = await q
  const out = [...linked]
  const seen = new Set(linked.map(r => r.user_id + '|' + r.full_name.toLowerCase()))
  for (const p of (gh ?? []) as { id: string; github_login: string }[]) {
    for (const full_name of await pushedRepos(p.github_login, since)) {
      const k = p.id + '|' + full_name.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push({ user_id: p.id, full_name, last_sha: null, author: p.github_login, auto: true })
    }
  }
  return out
}

/** Today 00:00 in America/New_York as an ISO string with offset. */
function nyMidnight(): string {
  const now = new Date()
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  const off = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' })
    .formatToParts(now).find(p => p.type === 'timeZoneName')?.value ?? 'GMT-5' // e.g. GMT-5
  const m = off.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/)
  const tz = m ? `${m[1]}${m[2].padStart(2, '0')}:${m[3] ?? '00'}` : '-05:00'
  return new Date(`${date}T00:00:00${tz}`).toISOString()
}

type Repo = { user_id: string; full_name: string; last_sha: string | null; author?: string; auto?: boolean }
type GhCommit = { sha: string; html_url: string; commit: { message: string; author: { date: string } | null; committer: { date: string } | null } }

async function syncRepo(r: Repo, since: string) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(r.full_name)) return { repo: r.full_name, error: 'bad full_name' }
  const author = r.author ? `&author=${encodeURIComponent(r.author)}` : ''
  const res = await fetch(`https://api.github.com/repos/${r.full_name}/commits?since=${encodeURIComponent(since)}&per_page=30${author}`, { headers: ghHeaders })
  if (!res.ok) return { repo: r.full_name, error: `github ${res.status}` }
  const commits = (await res.json()) as GhCommit[]
  const now = new Date().toISOString()
  if (!commits.length) {
    if (r.auto) return { repo: r.full_name, inserted: 0 }
    await admin.from('repos').update({ last_synced_at: now }).eq('user_id', r.user_id)
    return { repo: r.full_name, inserted: 0 }
  }
  const { data: mem } = await admin.from('event_members').select('event_id').eq('user_id', r.user_id)
    .order('joined_at', { ascending: false }).limit(1).maybeSingle()
  const event_id = mem?.event_id ?? null
  const rows = commits.map(c => ({
    user_id: r.user_id,
    event_id,
    kind: 'commit',
    title: (r.auto ? r.full_name.split('/')[1] + ' · ' : '') + c.commit.message.split('\n')[0].slice(0, 200),
    body: c.commit.message,
    sha: c.sha,
    url: c.html_url,
    created_at: c.commit.author?.date ?? c.commit.committer?.date ?? now,
    visibility: 'event',
  }))
  // unique index moments_user_sha is partial (sha is not null), which PostgREST upsert can't target:
  // skip shas we already have, and ignore duplicate-key races per row.
  const { data: have } = await admin.from('moments').select('sha').eq('user_id', r.user_id).in('sha', rows.map(x => x.sha))
  const seen = new Set((have ?? []).map(h => h.sha))
  const fresh = rows.filter(x => !seen.has(x.sha))
  let inserted = 0
  if (fresh.length) {
    const { data: ins, error } = await admin.from('moments').insert(fresh).select('id')
    if (!error) inserted = ins?.length ?? 0
    else if (error.code === '23505') {
      for (const row of fresh) {
        const { error: e1 } = await admin.from('moments').insert(row)
        if (!e1) inserted++
        else if (e1.code !== '23505') return { repo: r.full_name, inserted, error: e1.message }
      }
    } else return { repo: r.full_name, error: error.message }
  }
  if (!r.auto) await admin.from('repos').update({ last_synced_at: now, last_sha: commits[0].sha }).eq('user_id', r.user_id)
  return { repo: r.full_name, inserted }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  let repos: Repo[] = []
  const secret = req.headers.get('x-cron-secret')
  if (secret) {
    const { data: ok } = await admin.rpc('check_cron_secret', { s: secret })
    if (ok !== true) return json({ error: 'bad cron secret' }, 401)
    const { data } = await admin.from('repos').select('user_id, full_name, last_sha')
    repos = await collect((data ?? []) as Repo[], null, nyMidnight())
  } else {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) return json({ error: 'sign in first' }, 401)
    const { data: u, error } = await admin.auth.getUser(token)
    if (error || !u.user) return json({ error: 'sign in first' }, 401)
    const { data } = await admin.from('repos').select('user_id, full_name, last_sha').eq('user_id', u.user.id)
    repos = await collect((data ?? []) as Repo[], [u.user.id], nyMidnight())
    if (!repos.length) return json({ error: 'no repo linked and no public repo pushed today' }, 404)
  }

  const since = nyMidnight()
  const results = []
  for (const r of repos) {
    try { results.push(await syncRepo(r, since)) } catch (e) { results.push({ repo: r.full_name, error: String(e) }) }
  }
  return json({ since, results })
})
