// Center Moment button opens this sheet: note, milestone, prompt, photo, voice.
import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase, track } from '../../lib/supabase'
import { useSession } from '../../lib/session'
import { KIcon, isPaused } from './kinds'
import { addLocal } from '../../lib/local'
import { isSample } from '../../lib/sample'
import './diary.css'

type K = 'note' | 'milestone' | 'prompt' | 'photo' | 'voice'
const KINDS: { id: K; label: string; ph: string }[] = [
  { id: 'note', label: 'Note', ph: 'What just happened?' },
  { id: 'milestone', label: 'Milestone', ph: 'What did you just get working?' },
  { id: 'prompt', label: 'Prompt', ph: 'Paste a prompt you gave an AI' },
  { id: 'photo', label: 'Photo', ph: 'Caption (optional)' },
  { id: 'voice', label: 'Voice', ph: 'Caption (optional)' },
]

/** Shrink a photo on the phone to ~1280px JPEG before upload. */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file).catch(() => null)
  if (!img) return file
  const s = Math.min(1, 1280 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * s); c.height = Math.round(img.height * s)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise(res => c.toBlob(b => res(b ?? file), 'image/jpeg', 0.85))
}

export default function MomentSheet({ onClose }: { onClose: () => void }) {
  const { user, event: ev, isLocal } = useSession()
  const event = isSample(ev) ? null : ev // the Sample night has no server row: moments stay private
  const [kind, setKind] = useState<K>('note')
  const [text, setText] = useState('')
  const [shared, setShared] = useState(true)
  const [photo, setPhoto] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [audio, setAudio] = useState<Blob | null>(null)
  const [rec, setRec] = useState<MediaRecorder | null>(null)
  const [secs, setSecs] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const paused = isPaused()
  const audioUrl = useMemo(() => (audio ? URL.createObjectURL(audio) : ''), [audio])
  const chunks = useRef<Blob[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => { if (!rec) return; const t = setInterval(() => setSecs(s => s + 1), 1000); return () => clearInterval(t) }, [rec])
  useEffect(() => () => { rec?.stream.getTracks().forEach(t => t.stop()) }, [rec])
  useEffect(() => { if (!photo) { setPreview(''); return } const u = URL.createObjectURL(photo); setPreview(u); return () => URL.revokeObjectURL(u) }, [photo])

  const startRec = async () => {
    setErr('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(m => MediaRecorder.isTypeSupported?.(m))
      const r = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      chunks.current = []
      r.ondataavailable = e => { if (e.data.size) chunks.current.push(e.data) }
      r.onstop = () => {
        stream.getTracks().forEach(t => t.stop())
        setAudio(new Blob(chunks.current, { type: (r.mimeType || mime || 'audio/webm').split(';')[0] }))
        setRec(null)
      }
      r.start(); setSecs(0); setAudio(null); setRec(r)
    } catch (e) { setErr('Microphone: ' + (e as Error).message) }
  }

  const ready = kind === 'photo' ? !!photo : kind === 'voice' ? !!audio : text.trim().length > 0

  const save = async () => {
    if ((!user && !isLocal) || !ready) return
    setBusy(true); setErr('')
    if (isLocal) {
      // Guest: everything stays on this phone (IndexedDB), nothing goes to Supabase.
      try {
        const blob = kind === 'photo' && photo ? await shrink(photo) : kind === 'voice' ? audio : null
        const t = text.trim(), firstLine = t.split('\n')[0].slice(0, 140)
        await addLocal({
          event_id: null, kind, title: t ? firstLine : kind === 'photo' ? 'Photo' : 'Voice note',
          body: t && t !== firstLine ? t : null, media_path: null,
          media_type: kind === 'photo' ? 'image/jpeg' : kind === 'voice' ? (audio?.type || 'audio/webm') : null,
          visibility: 'private', blob,
        })
        window.dispatchEvent(new Event('diary:moment'))
        onClose()
      } catch (e) { setErr((e as Error).message); setBusy(false) }
      return
    }
    if (!user) return
    try {
      let media_path: string | null = null, media_type: string | null = null
      if (kind === 'photo' && photo) {
        const blob = await shrink(photo)
        media_path = `${user.id}/${crypto.randomUUID()}.jpg`; media_type = 'image/jpeg'
        const { error } = await supabase.storage.from('photos').upload(media_path, blob, { contentType: media_type })
        if (error) throw error
      }
      if (kind === 'voice' && audio) {
        media_type = audio.type || 'audio/webm'
        const ext = media_type.includes('mp4') ? 'm4a' : media_type.includes('ogg') ? 'ogg' : 'webm'
        media_path = `${user.id}/${crypto.randomUUID()}.${ext}`
        const { error } = await supabase.storage.from('voice').upload(media_path, audio, { contentType: media_type })
        if (error) throw error
      }
      const t = text.trim()
      const firstLine = t.split('\n')[0].slice(0, 140)
      const title = t ? firstLine : kind === 'photo' ? 'Photo' : 'Voice note'
      const body = t && t !== firstLine ? t : null
      const { error } = await supabase.from('moments').insert({
        user_id: user.id, event_id: event?.id ?? null, kind, title, body, media_path, media_type,
        visibility: shared && event ? 'event' : 'private',
      })
      if (error) throw error
      window.dispatchEvent(new Event('diary:moment'))
      track('moment_add', { kind })
      onClose()
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  const cur = KINDS.find(k => k.id === kind)!
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet msheet" onClick={e => e.stopPropagation()}>
        <div className="sheet-grip" />
        <div className="mrow">
          <h2>New moment</h2>
          {paused && <span className="pill paused-pill"><KIcon name="pause" size={12} />Paused</span>}
        </div>
        <div className="kinds" role="tablist">
          {KINDS.map(k => (
            <button key={k.id} role="tab" aria-selected={kind === k.id} className={'kchip' + (kind === k.id ? ' on' : '')}
              onClick={() => { setKind(k.id); setErr('') }}><KIcon name={k.id} size={16} />{k.label}</button>
          ))}
        </div>

        {kind === 'photo' && (
          <>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => setPhoto(e.target.files?.[0] ?? null)} />
            {preview
              ? <button className="ppreview" onClick={() => fileRef.current?.click()}><img src={preview} alt="Selected photo" /></button>
              : <button className="pick" onClick={() => fileRef.current?.click()}><KIcon name="photo" size={28} />Take or choose a photo</button>}
          </>
        )}

        {kind === 'voice' && (
          <div className="voicebox">
            {rec
              ? <button className="recbtn on" onClick={() => rec.stop()}><KIcon name="stop" size={22} />Stop · {secs}s</button>
              : <button className="recbtn" onClick={startRec}><KIcon name="voice" size={22} />{audio ? 'Record again' : 'Tap to record'}</button>}
            {audio && !rec && <audio controls src={audioUrl} />}
            <p className="muted small">Any language. It gets a transcript you can search by meaning.</p>
          </div>
        )}

        <textarea className="mtext" rows={kind === 'prompt' ? 5 : 3} placeholder={cur.ph} value={text}
          onChange={e => setText(e.target.value)} autoFocus={kind !== 'photo' && kind !== 'voice'} />

        <div className="vis">
          <button className={'vopt' + (shared ? ' on' : '')} disabled={!event} onClick={() => setShared(true)}><KIcon name="group" size={16} />Shared with event</button>
          <button className={'vopt' + (!shared || !event ? ' on' : '')} onClick={() => setShared(false)}><KIcon name="lock" size={16} />Private</button>
        </div>
        {isLocal ? <p className="muted small">Guest diary: this moment is saved only on this phone.</p>
          : isSample(ev) ? <p className="muted small">Sample night: your moment is saved to your diary as private.</p>
          : !event && <p className="muted small">Not checked in: this moment stays private.</p>}
        {err && <p className="err">{err}</p>}
        <button className="btn grad" disabled={!ready || busy || !!rec} onClick={save}>{busy ? 'Saving…' : 'Save moment'}</button>
        <button className="btn ghost" onClick={onClose}>Cancel</button>
      </div>
    </div>
  )
}
