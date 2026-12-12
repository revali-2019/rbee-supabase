// Guest diary on the phone: moments (and their photo/voice blobs) live in IndexedDB.
// Guests make no Supabase calls at all; "Keep with GitHub" uploads this diary once.
import type { Moment } from './supabase'

export type LocalMoment = Moment & { blob?: Blob | null }

const DB = 'hackathon-diary', STORE = 'moments'
let dbp: Promise<IDBDatabase> | null = null
function db(): Promise<IDBDatabase> {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' })
    r.onsuccess = () => res(r.result)
    r.onerror = () => rej(r.error)
  })
  return dbp
}
function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(d => new Promise<T>((res, rej) => {
    const req = fn(d.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => res(req.result)
    req.onerror = () => rej(req.error)
  }))
}

export const LOCAL_ID = 'on-this-phone'

export async function listLocal(): Promise<LocalMoment[]> {
  const all = await tx<LocalMoment[]>('readonly', s => s.getAll() as IDBRequest<LocalMoment[]>)
  return all.sort((a, b) => b.created_at.localeCompare(a.created_at))
}
export async function addLocal(m: Omit<LocalMoment, 'id' | 'user_id' | 'created_at' | 'transcript' | 'sha' | 'url'>) {
  const row: LocalMoment = { id: crypto.randomUUID(), user_id: LOCAL_ID, created_at: new Date().toISOString(), transcript: null, sha: null, url: null, ...m }
  await tx('readwrite', s => s.put(row))
  return row
}
export async function clearLocal() { await tx('readwrite', s => s.clear()) }
export async function countLocal() { return tx<number>('readwrite', s => s.count()) }

// Session flags
const LOCAL_KEY = 'diary.local', MIGRATE_KEY = 'diary.migrate'
export const isLocalOn = () => localStorage.getItem(LOCAL_KEY) === '1'
export const setLocalOn = (on: boolean) => (on ? localStorage.setItem(LOCAL_KEY, '1') : localStorage.removeItem(LOCAL_KEY))
export const wantMigrate = () => localStorage.getItem(MIGRATE_KEY) === '1'
export const setWantMigrate = (on: boolean) => (on ? localStorage.setItem(MIGRATE_KEY, '1') : localStorage.removeItem(MIGRATE_KEY))
