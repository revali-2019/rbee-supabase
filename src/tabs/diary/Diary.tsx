// Diary tab (practice-1 order): check in → stats + pause → story fold → memory → repo → moments timeline.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase, track, type Moment, type Profile } from '../../lib/supabase'
import { useSession } from '../../lib/session'
import { Face, KIcon, KIND_LABEL, hhmm, isPaused, setPaused } from './kinds'
import MemoryCard from './Memory'
import './diary.css'

export default function Diary() {
  const { user, event } = useSession()
  const [moments, setMoments] = useState<Moment[]>([])
  const [loaded, setLoaded] = useState(false)
  const [joined, setJoined] = useState<string | null>(null)
  const [paused, setP] = useState(isPaused())
  const uid = user?.id

  const load = useCallback(async () => {
    if (!uid) return
    const { data } = await supabase.from('moments').select('*').eq('user_id', uid)
      .order('created_at', { ascending: false }).limit(300)
    setMoments((data as Moment[]) ?? []); setLoaded(true)
  }, [uid])

  useEffect(() => {
    if (!uid) return
    load()
    const ch = supabase.channel('diary-moments-' + uid)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'moments', filter: `user_id=eq.${uid}` }, () => load())
      .subscribe()
    const onMoment = () => load()
    const onPause = () => setP(isPaused())
    window.addEventListener('diary:moment', onMoment)
    window.addEventListener('diary:paused', onPause)
    return () => {
      supabase.removeChannel(ch)
      window.removeEventListener('diary:moment', onMoment)
      window.removeEventListener('diary:paused', onPause)
    }
  }, [uid, load])

  useEffect(() => {
    if (!uid || !event) { setJoined(null); return }
    supabase.from('event_members').select('joined_at').eq('event_id', event.id).eq('user_id', uid).maybeSingle()
      .then(({ data }) => setJoined(data?.joined_at ?? null))
  }, [uid, event?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const own = useMemo(() => moments.filter(m => m.kind !== 'checkin'), [moments])
  const count = (k: string) => moments.filter(m => m.kind === k).length

  const togglePause = () => { setPaused(!paused); setP(!paused); track('pause', { paused: !paused }) }

  return (
    <section className="tab diary">
      {!event && <CheckIn />}

      <div className="statwrap">
        <div className="stats">
          <Stat n={joined ? hhmm(joined) : '—'} l="started" />
          <Stat n={own.length} l="moments" />
          <Stat n={count('commit')} l="commits" />
          <Stat n={count('deploy')} l="deploys" />
          <Stat n={count('photo')} l="photos" />
        </div>
        <button className={'pausebtn' + (paused ? ' on' : '')} onClick={togglePause}>
          <i />{paused ? 'Paused · Resume' : 'Capturing · Pause'}
        </button>
      </div>

      {uid && <StoryFold uid={uid} eventId={event?.id ?? null} moments={own} start={joined ?? event?.starts_at ?? null} />}

      {event && uid && own.length > 0 && <MemoryCard event={event} userId={uid} />}

      {uid && <RepoCard uid={uid} />}

      <Timeline moments={moments} loaded={loaded} />
    </section>
  )
}

function Stat({ n, l }: { n: number | string; l: string }) {
  return <div className="stat"><b>{n}</b><span>{l}</span></div>
}

function CheckIn() {
  const { checkIn } = useSession()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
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
      <button className="linkbtn" onClick={() => window.dispatchEvent(new Event('diary:events'))}>Choose from events</button>
    </div>
  )
}

function StoryFold({ uid, eventId, moments, start }: { uid: string; eventId: string | null; moments: Moment[]; start: string | null }) {
  const [open, setOpen] = useState(false)
  const [faces, setFaces] = useState<Profile[]>([])
  useEffect(() => {
    if (!open || !eventId) return
    supabase.from('connections').select('user_id, other_id').eq('event_id', eventId)
      .or(`user_id.eq.${uid},other_id.eq.${uid}`).then(async ({ data }) => {
        const ids = [...new Set((data ?? []).map(c => (c.user_id === uid ? c.other_id : c.user_id)))]
        if (!ids.length) { setFaces([]); return }
        const { data: ps } = await supabase.from('profiles').select('*').in('id', ids.slice(0, 5))
        setFaces((ps as Profile[]) ?? [])
      })
  }, [open, eventId, uid])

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

function RepoCard({ uid }: { uid: string }) {
  const [repo, setRepo] = useState<{ full_name: string; last_synced_at: string | null } | null>(null)
  const [val, setVal] = useState('')
  const [edit, setEdit] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => {
    const get = () => supabase.from('repos').select('full_name,last_synced_at').eq('user_id', uid).maybeSingle().then(({ data }) => setRepo(data))
    get()
    const t = setInterval(get, 30000)
    return () => clearInterval(t)
  }, [uid])
  const save = async () => {
    const m = val.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '').match(/^([\w.-]+)\/([\w.-]+)$/)
    if (!m) { setErr('Use owner/repo, for example octo-org/demo-app'); return }
    const full_name = `${m[1]}/${m[2]}`
    const { error } = await supabase.from('repos').upsert({ user_id: uid, full_name, last_synced_at: null, last_sha: null })
    if (error) { setErr(error.message); return }
    setRepo({ full_name, last_synced_at: null }); setEdit(false); setErr(''); track('repo_connect')
  }
  if (repo && !edit) return (
    <div className="card repo">
      <span className="ricon"><KIcon name="commit" size={20} /></span>
      <div className="rtext">
        <b><a href={`https://github.com/${repo.full_name}`} target="_blank" rel="noreferrer">{repo.full_name}</a></b>
        <small className="muted">{repo.last_synced_at ? `Last sync ${hhmm(repo.last_synced_at)} · commits come in by themselves` : 'Connected · first sync within a minute'}</small>
      </div>
      <button className="linkbtn" onClick={() => { setVal(repo.full_name); setEdit(true) }}>Change</button>
    </div>
  )
  return (
    <div className="card">
      <h3>Connect your repo</h3>
      <p className="muted">Public GitHub repo. Your commits show up here by themselves.</p>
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
  useEffect(() => {
    const need = (k: string) => moments.filter(m => m.kind === k && m.media_path && !urls[m.media_path]).map(m => m.media_path!)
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
                  {m.kind === 'photo' && m.media_path && (urls[m.media_path]
                    ? <a href={urls[m.media_path]} target="_blank" rel="noreferrer"><img className="tlphoto" src={urls[m.media_path]} alt={m.title ?? 'Photo'} loading="lazy" /></a>
                    : <div className="tlphoto ph" />)}
                  {m.kind === 'voice' && m.media_path && urls[m.media_path] && <audio className="tlaudio" controls preload="none" src={urls[m.media_path]} />}
                  {m.kind === 'voice' && (m.transcript
                    ? <div className="tltext">“{m.transcript}”</div>
                    : <div className="muted small">Transcript on its way…</div>)}
                  <div className="tlmeta">
                    {hhmm(m.created_at)} · {KIND_LABEL[m.kind]}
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
