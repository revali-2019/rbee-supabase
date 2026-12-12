// cleanup-guests: Cron once a day (x-cron-secret). Deletes anonymous (guest) accounts older than 7 days,
// with their files in Storage. Their rows go with them (foreign keys cascade from profiles).
// New guests keep their diary on the phone, so after this branch no new guest accounts are made.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})
const BUCKETS = ['photos', 'voice', 'memories']
const MAX_AGE_DAYS = 7
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'Content-Type': 'application/json' } })

async function removeFiles(uid: string) {
  let n = 0
  for (const b of BUCKETS) {
    const { data } = await admin.storage.from(b).list(uid, { limit: 1000 })
    const paths = (data ?? []).filter(f => f.id).map(f => `${uid}/${f.name}`)
    if (paths.length) { await admin.storage.from(b).remove(paths); n += paths.length }
  }
  return n
}

Deno.serve(async req => {
  const s = req.headers.get('x-cron-secret') ?? ''
  const ok = s ? (await admin.rpc('check_cron_secret', { s })).data === true : false
  if (!ok) return json({ error: 'bad cron secret' }, 401)
  const dryRun = new URL(req.url).searchParams.get('dry') === '1'

  const cutoff = Date.now() - MAX_AGE_DAYS * 864e5
  const old: string[] = []
  for (let page = 1; page < 50; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) return json({ error: error.message }, 500)
    for (const u of data.users) if (u.is_anonymous && new Date(u.created_at).getTime() < cutoff) old.push(u.id)
    if (data.users.length < 1000) break
  }
  if (dryRun) return json({ would_delete: old.length })

  let users = 0, files = 0
  for (const id of old.slice(0, 200)) {
    files += await removeFiles(id)
    const { error } = await admin.auth.admin.deleteUser(id)
    if (!error) users++
  }
  return json({ deleted_users: users, deleted_files: files, left: Math.max(0, old.length - 200) })
})
