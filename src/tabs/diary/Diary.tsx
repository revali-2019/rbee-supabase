// Diary tab (practice-1 order): check in → stats + pause → story fold → memory → repo → moments timeline.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, track, type Moment, type Profile } from '../../lib/supabase'
import { useSession } from '../../lib/session'
import { Face, KIcon, KIND_LABEL, hhmm, isPaused, setPaused } from './kinds'
import MemoryCard from './Memory'
import { listLocal, type LocalMoment } from '../../lib/local'
import { isSample, sampleMoments, SAMPLE_PEOPLE, SAMPLE_REPO } from '../../lib/sample'
import { Icon } from '../../ui/Icon'
import './diary.css'

export default function Diary() {
  const { user, event, isLocal } = useSession()
  const sample = isSample(event)
  const [mine, setMine] = useState<LocalMoment[]>([])
  const [loaded, setLoaded] = useState(false)
  const [joined, setJoined] = useState<string | null>(null)
  const [paused, setP] = useState(isPaused())
  const uid = user?.id

  const load = useCallback(async () => {
    if (isLocal) { setMine(await listLocal().catch(() => [])); setLoaded(true); return }
    if (!uid) return
    const { data } = await supabase.from('moments').select('*').eq('user_id', uid)
      .order('created_at', { ascending: false }).limit(300)
    setMine((data as Moment[]) ?? []); setLoaded(true)
  }, [uid, isLocal])

  // Your moments, plus the sample ones while you are in the Sample night.
  const moments = useMemo(() => (sample
    ? [...mine, ...sampleMoments()].sort((a, b) => b.created_at.localeCompare(a.created_at))
    : mine), [mine, sample])

  useEffect(() => {
    if (!uid && !isLocal) return
    load()
    // Realtime only for signed-in diaries (commits and transcripts arrive from the server).
    const ch = uid ? supabase.channel('diary-moments-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'moments', filter: `user_id=eq.${uid}` }, () => load())
      .subscribe() : null
    const onMoment = () => load()
    const onPause = () => setP(isPaused())
    window.addEventListener('diary:moment', onMoment)
    window.addEventListener('diary:paused', onPause)
    return () => {
      if (ch) supabase.removeChannel(ch)
      window.removeEventListener('diary:moment', onMoment)
      window.removeEventListener('diary:paused', onPause)
    }
  }, [uid, isLocal, load])

  useEffect(() => {
    if (!uid || !event || sample) { setJoined(null); return }
    supabase.from('event_members').select('joined_at').eq('event_id', event.id).eq('user_id', uid).maybeSingle()
      .then(({ data }) => setJoined(data?.joined_at ?? null))
  }, [uid, event?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const own = useMemo(() => moments.filter(m => m.kind !== 'checkin'), [moments])
  const count = (k: string) => moments.filter(m => m.kind === k).length

  const togglePause = () => { setPaused(!paused); setP(!paused); track('pause', { paused: !paused }) }

  return (
    <section className="tab diary">
      {isLocal && <PhoneNote />}
      {!event && <CheckIn />}

      <div className="statwrap">
        <div className="stats">
          <Stat n={joined ? hhmm(joined) : sample && event ? hhmm(event.starts_at) : '—'} l="started" />
          <Stat n={own.length} l="moments" />
          <Stat n={count('commit')} l="commits" />
          <Stat n={count('deploy')} l="deploys" />
          <Stat n={count('photo')} l="photos" />
        </div>
        <button className={'pausebtn' + (paused ? ' on' : '')} onClick={togglePause}>
          <i />{paused ? 'Paused · Resume' : 'Capturing · Pause'}
        </button>
      </div>

      <StoryFold uid={uid ?? null} eventId={event?.id ?? null} sample={sample} moments={own} start={joined ?? event?.starts_at ?? null} />

      {event && own.length > 0 && (isLocal || sample
        ? <MemoryCard event={event} userId={uid ?? ''} local={own} />
        : uid && <MemoryCard event={event} userId={uid} />)}

      {sample ? <SampleRepo /> : isLocal ? <RepoSignIn /> : uid && <RepoCard uid={uid} />}

      <Timeline moments={moments} loaded={loaded} />
    </section>
  )
}

function Stat({ n, l }: { n: number | string; l: string }) {
  return <div className="stat"><b>{n}</b><span>{l}</span></div>
}

function CheckIn() {
  const { checkIn, isLocal } = useSession()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (isLocal) return (
    <div className="card checkin">
      <h3>Try the Sample night</h3>
      <p className="muted">A sample hackathon with moments, commits, photos and a memory, so you can see every part of the diary.</p>
      <button className="btn sm grad" onClick={() => checkIn('SAMPLE')}>Open the Sample night</button>
    </div>
  )
  const go = async () => {
    setBusy(true); setErr('')
    try { await checkIn(code.trim().toUpperCase()) } catch (e) { setErr((e as Error).message || 'Unknown code') }
    setBusy(false)
  }
  return (
    <div className="card checkin">
      <h3>Check in to tonight's event</h3>
      <p className="muted">Type the event code from the wall, or pick an event.</p>
      <div className="row">
        <input className="din" placeholder="Event code" value={code} autoCapitalize="characters"
          onChange={e => setCode(e.target.value)} onKeyDown={e => e.key === 'Enter' && code && go()} />
        <button className="btn sm grad" disabled={!code.trim() || busy} onClick={go}>{busy ? '…' : 'Check in'}</button>
      </div>
      {err && <p className="err">{err}</p>}
      <div className="row">
        <button className="linkbtn" onClick={() => checkIn('SAMPLE')}>Try the Sample night</button>
        <button className="linkbtn" onClick={() => window.dispatchEvent(new Event('diary:events'))}>Choose from events</button>
      </div>
    </div>
  )
}

function StoryFold({ uid, eventId, sample, moments, start }: { uid: string | null; eventId: string | null; sample: boolean; moments: Moment[]; start: string | null }) {
  const [open, setOpen] = useState(false)
  const [faces, setFaces] = useState<Profile[]>([])
  useEffect(() => {
    if (sample) { setFaces(SAMPLE_PEOPLE.map(p => ({ id: p.id, display_name: p.name, face_seed: p.face_seed, avatar_url: null, github_login: null, linkedin_url: null }))); return }
    if (!open || !eventId || !uid) return
    supabase.from('connections').select('user_id, other_id').eq('event_id', eventId)
      .or(`user_id.eq.${uid},other_id.eq.${uid}`).then(async ({ data }) => {
        const ids = [...new Set((data ?? []).map(c => (c.user_id === uid ? c.other_id : c.user_id)))]
        if (!ids.length) { setFaces([]); return }
        const { data: ps } = await supabase.from('profiles').select('*').in('id', ids.slice(0, 5))
        setFaces((ps as Profile[]) ?? [])
      })
  }, [open, eventId, uid, sample])

  const bars = useMemo(() => {
    const ts = moments.map(m => new Date(m.created_at).getTime())
    if (!ts.length) return []
    const s0 = Math.min(start ? new Date(start).getTime() : Infinity, ...ts)
    const t0 = Math.floor(s0 / 600000) * 600000
    const n = Math.min(36, Math.max(6, Math.ceil((Math.max(Date.now(), ...ts) - t0) / 600000)))
    const b = Array.from({ length: n }, (_, i) => ({ t: t0 + i * 600000, c: 0 }))
    for (const t of ts) { const i = Math.floor((t - t0) / 600000); if (b[i]) b[i].c++ }
    return n === 36 ? b.slice(-36) : b
  }, [moments, start])
  const max = Math.max(1, ...bars.map(b => b.c))

  const kinds = ['note', 'milestone', 'prompt', 'photo', 'voice', 'commit'].map(k => [k, moments.filter(m => m.kind === k).length] as const).filter(([, n]) => n)
  const summary = moments.length
    ? `${moments.length} moment${moments.length === 1 ? '' : 's'} so far: ` + kinds.map(([k, n]) => `${n} ${KIND_LABEL[k]}${n === 1 ? '' : 's'}`).join(', ') + '.'
    : 'Nothing yet. Tap + to add your first moment.'

  return (
    <div className="card fold">
      <button className="foldhead" onClick={() => { setOpen(!open); if (!open) track('story_fold') }} aria-expanded={open}>
        <b>Story of the night</b><span className={'chev' + (open ? ' up' : '')}><KIcon name="chev" size={18} /></span>
      </button>
      {open && (
        <div className="foldbody">
          <p>{summary}</p>
          {eventId && (
            <>
              <h4>People you met</h4>
              {faces.length
                ? <div className="faces">{faces.map(p => (
                    <div key={p.id} className="facei"><Face seed={p.face_seed ?? p.id} url={p.avatar_url} /><small>{p.display_name ?? p.github_login ?? 'Guest'}</small></div>
                  ))}</div>
                : <p className="muted small">No one yet. Scan a badge on the People tab.</p>}
            </>
          )}
          <h4>Your moments, every 10 minutes</h4>
          {bars.length
            ? <div className="bars" aria-label="Moments per 10 minutes">
                {bars.map(b => <div key={b.t} className="bar" title={`${hhmm(new Date(b.t).toISOString())}: ${b.c}`}>
                  <i className="grad" style={{ height: `${(b.c / max) * 100}%` }} /></div>)}
              </div>
            : <p className="muted small">The chart fills in as you add moments.</p>}
          {bars.length > 0 && <div className="barax muted"><span>{hhmm(new Date(bars[0].t).toISOString())}</span><span>now</span></div>}
        </div>
      )}
    </div>
  )
}

/** Guest note: what "on this phone" means. */
function PhoneNote() {
  const { keepWithGitHub } = useSession()
  return (
    <div className="card phonenote">
      <b>Guest diary · saved only on this phone</b>
      <p className="muted small">Nothing you add is sent to our servers. Keep it with GitHub to save it online and to check in to real events, meet people, bring in your commits and ask AI.</p>
      <button className="btn dark sm" onClick={keepWithGitHub}><Icon name="github" size={16} />Keep with GitHub</button>
    </div>
  )
}

function SampleRepo() {
  return (
    <div className="card repo">
      <span className="ricon"><KIcon name="commit" size={20} /></span>
      <div className="rtext">
        <b>{SAMPLE_REPO}</b>
        <small className="muted">Sample repo · its commits are in the timeline below</small>
      </div>
    </div>
  )
}

function RepoSignIn() {
  const { keepWithGitHub } = useSession()
  return (
    <div className="card">
      <h3>Bring in your commits</h3>
      <p className="muted">Sign in with GitHub and the commits you push today show up here by themselves.</p>
      <button className="btn dark sm" onClick={keepWithGitHub}><Icon name="github" size={16} />Keep with GitHub</button>
    </div>
  )
}

const SYNC_KEY = 'diary.lastSync'
/** Pull my commits now (github-sync with my JWT). Cron only syncs while an event is open. */
async function syncNow(force = false) {
  const last = Number(localStorage.getItem(SYNC_KEY) || 0)
  if (!force && Date.now() - last < 2 * 60_000) return
  localStorage.setItem(SYNC_KEY, String(Date.now()))
  await supabase.functions.invoke('github-sync', { body: {} }).catch(() => {})
}

function RepoCard({ uid }: { uid: string }) {
  const { profile } = useSession()
  const gh = profile?.github_login
  const [repo, setRepo] = useState<{ full_name: string; last_synced_at: string | null } | null>(null)
  const [val, setVal] = useState('')
  const [edit, setEdit] = useState(false)
  const [err, setErr] = useState('')
  const [syncing, setSyncing] = useState(false)
  const get = useCallback(() => supabase.from('repos').select('full_name,last_synced_at').eq('user_id', uid).maybeSingle().then(({ data }) => setRepo(data)), [uid])
  useEffect(() => {
    get()
    syncNow().then(get) // once when the Diary opens (at most every 2 min)
  }, [get])
  const sync = async () => { setSyncing(true); await syncNow(true); await get(); setSyncing(false); track('sync_now') }
  const save = async () => {
    const m = val.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '').match(/^([\w.-]+)\/([\w.-]+)$/)
    if (!m) { setErr('Use owner/repo, for example octo-org/demo-app'); return }
    const full_name = `${m[1]}/${m[2]}`
    const { error } = await supabase.from('repos').upsert({ user_id: uid, full_name, last_synced_at: null, last_sha: null })
    if (error) { setErr(error.message); return }
    setRepo({ full_name, last_synced_at: null }); setEdit(false); setErr(''); track('repo_connect')
    syncNow(true).then(get)
  }
  const syncBtn = <button className="linkbtn" disabled={syncing} onClick={sync}>{syncing ? 'Syncing…' : 'Sync now'}</button>
  if (repo && !edit) return (
    <div className="card repo">
      <span className="ricon"><KIcon name="commit" size={20} /></span>
      <div className="rtext">
        <b><a href={`https://github.com/${repo.full_name}`} target="_blank" rel="noreferrer">{repo.full_name}</a></b>
        <small className="muted">{repo.last_synced_at ? `Last sync ${hhmm(repo.last_synced_at)}` : 'Connected'}{gh ? ` · plus every public repo @${gh} pushed today` : ''}</small>
      </div>
      {syncBtn}
      <button className="linkbtn" onClick={() => { setVal(repo.full_name); setEdit(true) }}>Change</button>
    </div>
  )
  return (
    <div className="card">
      <h3>{gh ? 'Your commits' : 'Connect your repo'}</h3>
      <p className="muted">{gh
        ? `Commits from every public repo @${gh} pushed today come in by themselves. Add one more repo (for example a team repo) if you like.`
        : 'Public GitHub repo. Your commits show up here when you open the Diary or tap Sync now.'}</p>
      {gh && <div className="row">{syncBtn}</div>}
      <div className="row">
        <input className="din" placeholder="owner/repo" value={val} autoCapitalize="none" autoCorrect="off"
          onChange={e => setVal(e.target.value)} onKeyDown={e => e.key === 'Enter' && save()} />
        <button className="btn sm grad" disabled={!val.trim()} onClick={save}>Connect</button>
      </div>
      {err && <p className="err">{err}</p>}
    </div>
  )
}

function Timeline({ moments, loaded }: { moments: Moment[]; loaded: boolean }) {
  const [open, setOpen] = useState(true)
  const [urls, setUrls] = useState<Record<string, string>>({})
  // photos and voice on this phone (blobs) and sample pictures (public paths) need no Storage call
  const direct = useMemo(() => {
    const d: Record<string, string> = {}
    for (const m of moments as LocalMoment[]) {
      if (m.blob) d[m.id] = URL.createObjectURL(m.blob)
      else if (m.media_path?.startsWith('/')) d[m.id] = m.media_path
    }
    return d
  }, [moments])
  useEffect(() => () => { Object.values(direct).forEach(u => u.startsWith('blob:') && URL.revokeObjectURL(u)) }, [direct])
  const src = (m: Moment) => direct[m.id] ?? (m.media_path ? urls[m.media_path] : undefined)
  useEffect(() => {
    const need = (k: string) => moments.filter(m => m.kind === k && m.media_path && !m.media_path.startsWith('/') && !(m as LocalMoment).blob && !urls[m.media_path]).map(m => m.media_path!)
    const ph = need('photo'), vo = need('voice')
    const go = async (b: string, paths: string[]) => {
      if (!paths.length) return
      const { data } = await supabase.storage.from(b).createSignedUrls(paths, 3600)
      const add: Record<string, string> = {}
      data?.forEach(d => { if (d.signedUrl && d.path) add[d.path] = d.signedUrl })
      setUrls(u => ({ ...u, ...add }))
    }
    go('photos', ph); go('voice', vo)
  }, [moments]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="tl">
      <button className="tlhead" onClick={() => setOpen(!open)} aria-expanded={open}>
        MOMENTS ({moments.length}) <span className={'chev' + (open ? ' up' : '')}><KIcon name="chev" size={16} /></span>
      </button>
      {open && (loaded && !moments.length
        ? <p className="muted small tlempty">No moments yet. Tap + to add a note, photo or voice note.</p>
        : <ol className="tllist">
            {moments.map(m => (
              <li key={m.id} className={'tli k-' + m.kind}>
                <span className="tldot"><KIcon name={m.kind} size={16} /></span>
                <div className="tlbody">
                  <div className="tltitle">{m.title || KIND_LABEL[m.kind]}</div>
                  {m.body && <div className="tltext">{m.body}</div>}
                  {m.kind === 'photo' && (src(m)
                    ? <a href={src(m)} target="_blank" rel="noreferrer"><img className="tlphoto" src={src(m)} alt={m.title ?? 'Photo'} loading="lazy" /></a>
                    : m.media_path && <div className="tlphoto ph" />)}
                  {m.kind === 'voice' && src(m) && <audio className="tlaudio" controls preload="none" src={src(m)} />}
                  {m.kind === 'voice' && (m.transcript
                    ? <div className="tltext">“{m.transcript}”</div>
                    : m.user_id === 'on-this-phone'
                      ? <div className="muted small">Transcripts come with GitHub sign-in.</div>
                      : <div className="muted small">Transcript on its way…</div>)}
                  <div className="tlmeta">
                    {hhmm(m.created_at)} · {KIND_LABEL[m.kind]}
                    {m.user_id === 'sample' && <> · <span className="sampletag">sample</span></>}
                    {m.visibility === 'private' && <> · <KIcon name="lock" size={12} /></>}
                    {m.sha && <> · <a href={m.url ?? '#'} target="_blank" rel="noreferrer">{m.sha.slice(0, 7)}</a></>}
                    {!m.sha && m.url && <> · <a href={m.url} target="_blank" rel="noreferrer">link</a></>}
                  </div>
                </div>
              </li>
            ))}
          </ol>)}
    </div>
  )
}
