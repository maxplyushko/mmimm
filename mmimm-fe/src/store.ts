import { useSyncExternalStore } from 'react'
import { ApiError, type Expense, type Me, type Member, apiFetch, del, getToken, post, put, readCache, writeCache } from './api'

export type Scope = 'me' | 'group'
export type Body = { kind: Expense['kind']; to?: string; amount: string; category: string; note: string; date: string; currency: string | null; private: boolean }
type Op = { t: 'add'; id: string; body: Body } | { t: 'edit'; id: string; body: Body } | { t: 'del'; id: string }
type State = { me: Expense[] | null; group: Expense[] | null; error: string }

const SCOPES: Scope[] = ['me', 'group']
const RETRY_MS = 30000
let state: State = { me: readCache('all:me'), group: readCache('all:group'), error: '' }
let queue: Op[] = readCache<Op[]>('queue') ?? []
let draining = false
let stale = false
const listeners = new Set<() => void>()

const sorted = (l: Expense[]) =>
  [...l].sort((a, b) => (a.date === b.date ? ((a.created_at ?? '') < (b.created_at ?? '') ? 1 : -1) : a.date < b.date ? 1 : -1))

function set(patch: Partial<State>) {
  state = { ...state, ...patch }
  for (const s of SCOPES) if (patch[s]) writeCache('all:' + s, patch[s])
  listeners.forEach((f) => f())
}

const saveQueue = () => writeCache('queue', queue)
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f))

export const useStore = () => useSyncExternalStore(subscribe, () => state)

export function resetStore() {
  state = { me: null, group: null, error: '' }
  queue = []
  listeners.forEach((f) => f())
}

const url = (s: Scope) => `/api/expenses?scope=${s}`

export async function ensureLoaded(hasGroup: boolean, force = false) {
  await Promise.all(
    SCOPES.filter((s) => (force || state[s] === null) && (s === 'me' || hasGroup)).map((s) =>
      apiFetch<Expense[]>(url(s)).then((l) => set({ [s]: sorted(l) }), (e) => set({ error: String(e) }))
    )
  )
}

export async function ensureMembers(): Promise<Member[]> {
  const hit = readCache<Member[]>('members')
  if (hit) return hit
  const m = await apiFetch<Member[]>('/api/groups/members')
  writeCache('members', m)
  return m
}

function toItem(id: string, b: Body, me: Me, prev?: Expense): Expense {
  const peer = b.kind === 'p2p' ? readCache<Member[]>('members')?.find((m) => m.id === b.to) : undefined
  return {
    ...prev,
    id,
    user_id: me.id,
    user_name: me.name,
    kind: b.kind,
    peer_id: b.kind === 'p2p' ? b.to : undefined,
    peer_name: peer?.name ?? prev?.peer_name,
    amount: String(Number(b.amount)),
    currency: (b.currency || me.currency).toUpperCase(),
    category: b.kind === 'p2p' ? 'Transfer' : b.category.trim(),
    note: b.note.trim(),
    date: b.date,
    private: b.private,
    created_at: prev?.created_at ?? new Date().toISOString(),
  }
}

function apply(op: Op, me: Me) {
  const next: Partial<State> = {}
  for (const s of SCOPES) {
    const l = state[s]
    if (!l) continue
    if (op.t === 'add') next[s] = sorted([toItem(op.id, op.body, me), ...l])
    else if (op.t === 'edit') next[s] = sorted(l.map((x) => (x.id === op.id ? toItem(op.id, op.body, me, x) : x)))
    else next[s] = l.filter((x) => x.id !== op.id)
  }
  set({ ...next, error: '' })
}

export function mutate(op: Op, me: Me) {
  apply(op, me)
  queue.push(op)
  saveQueue()
  void drain()
}

export const newId = () => 'tmp-' + crypto.randomUUID()

function remap(tmp: string, real: Expense) {
  const next: Partial<State> = {}
  for (const s of SCOPES) if (state[s]) next[s] = state[s]!.map((x) => (x.id === tmp ? { ...x, ...real } : x))
  set(next)
  queue = queue.map((o) => (o.t !== 'add' && o.id === tmp ? { ...o, id: real.id } : o))
}

async function send(op: Op) {
  if (op.t === 'add') remap(op.id, await post<Expense>('/api/expenses', op.body))
  else if (op.t === 'edit') await put(`/api/expenses/${op.id}`, op.body)
  else await del(`/api/expenses/${op.id}`)
}

export async function drain() {
  if (draining || !getToken()) return
  draining = true
  let retry = false
  try {
    while (queue.length) {
      const op = queue[0]
      try {
        await send(op)
        queue.shift()
      } catch (e) {
        if (!(e instanceof ApiError) || e.status >= 500) {
          retry = true
          break
        }
        queue.shift()
        stale = true
        set({ error: String(e.detail ?? e.message) })
      }
      saveQueue()
    }
    saveQueue()
    if (stale && !queue.length) {
      stale = false
      const err = state.error
      await ensureLoaded(!!readCache<Me>('me')?.group, true)
      set({ error: err })
    }
  } finally {
    draining = false
    if (retry) setTimeout(() => void drain(), RETRY_MS)
  }
}

window.addEventListener('online', () => void drain())
void drain()
