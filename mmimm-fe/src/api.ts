import { GUEST_TOKEN, guestFetch } from './guest'
import type { Locale } from './i18n'

const TOKEN_KEY = 'token'

export type Group = { id: string; name: string; inviteCode: string }
export type Me = { id: string; email: string; name: string; currency: string; globalCategories: Categories | null; group: Group | null }
export type Kind = 'expense' | 'income'
export type Member = { id: string; name: string }
export type Translations = Partial<Record<Locale, string>>
export type Categories = Record<Kind, [string, string, (string | Translations)?][]>
export type Expense = {
  id: string
  user_id: string
  user_name?: string
  kind: Kind | 'p2p'
  peer_id?: string
  peer_name?: string
  link_id?: string
  amount: string
  currency: string
  category: string
  note: string
  date: string
  private?: boolean
  group_balance?: boolean
  pending?: boolean
}

export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(typeof detail === 'string' ? detail : `HTTP ${status}`)
  }
}

export function errorText(e: unknown) {
  if (!(e instanceof ApiError)) return String(e)
  if (Array.isArray(e.detail)) return e.detail.map((d: { loc?: string[]; msg: string }) => `${d.loc?.at(-1) ?? ''}: ${d.msg}`).join('; ')
  return String(e.detail ?? e.message)
}

let inflight = 0

/** Applies a UI change at once and runs the request in background; on failure calls the undo returned by apply. Resolves to error text or ''. `idle` runs once no optimistic request is in flight. */
export async function optimistic(apply: () => (() => void) | void, request: () => Promise<unknown>, idle?: () => unknown): Promise<string> {
  const undo = apply()
  inflight++
  const err = await request().then(() => '', (e) => {
    undo?.()
    return errorText(e)
  })
  if (!--inflight) await idle?.()
  return err
}

export const busy = () => inflight > 0

export const getToken =() => localStorage.getItem(TOKEN_KEY)
const CACHE = 'cache:'
export const setToken = (t: string | null) => {
  if (t) return localStorage.setItem(TOKEN_KEY, t)
  localStorage.removeItem(TOKEN_KEY)
  Object.keys(localStorage).filter((k) => k.startsWith(CACHE)).forEach((k) => localStorage.removeItem(k))
}
export const readCache = <T,>(k: string): T | null => {
  try {
    return JSON.parse(localStorage.getItem(CACHE + k) ?? 'null')
  } catch {
    return null
  }
}
export const writeCache = (k: string, v: unknown) => {
  try {
    localStorage.setItem(CACHE + k, JSON.stringify(v))
  } catch {
    Object.keys(localStorage).filter((x) => x.startsWith(CACHE + 'exp:')).forEach((x) => localStorage.removeItem(x))
  }
}

type Gsi = { initialize(o: unknown): void; prompt(cb: (n: { isNotDisplayed(): boolean; isSkippedMoment(): boolean; isDismissedMoment(): boolean }) => void): void }
let refreshing: Promise<void> | null = null

function refreshToken() {
  refreshing ??= new Promise<void>((resolve, reject) => {
    const g = (window as unknown as { google?: { accounts: { id: Gsi } } }).google?.accounts.id
    if (!g) return reject(new Error('gsi'))
    g.initialize({
      client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
      auto_select: true,
      callback: (r: { credential: string }) => {
        setToken(r.credential)
        resolve()
      },
    })
    g.prompt((n) => {
      if (n.isNotDisplayed() || n.isSkippedMoment() || n.isDismissedMoment()) reject(new Error('no silent login'))
    })
  }).finally(() => {
    refreshing = null
  })
  return refreshing
}

export async function apiFetch<T>(path: string, init: RequestInit = {}, retried = false): Promise<T> {
  if (getToken() === GUEST_TOKEN) {
    const g = guestFetch(init.method ?? 'GET', path.replace(/^\/api/, ''), init.body ? JSON.parse(init.body as string) : undefined)
    if (g.status >= 400) throw new ApiError(g.status, g.detail ?? null)
    return g.data as T
  }
  const res = await fetch(import.meta.env.VITE_GAS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      idToken: getToken(),
      method: init.method ?? 'GET',
      path: path.replace(/^\/api/, ''),
      body: init.body ? JSON.parse(init.body as string) : undefined,
    }),
  })
  const out = (await res.json().catch(() => null)) as { status: number; data?: T; detail?: unknown; session?: string } | null
  if (!out) throw new ApiError(res.status, null)
  if (out.session) setToken(out.session)
  if (out.status === 401 && !retried) {
    try {
      await refreshToken()
    } catch {
      setToken(null)
      location.reload()
      throw new ApiError(401, out.detail ?? null)
    }
    return apiFetch<T>(path, init, true)
  }
  if (out.status >= 400) throw new ApiError(out.status, out.detail ?? null)
  return out.data as T
}

export const post = <T,>(path: string, data: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(data) })

export const put = <T,>(path: string, data: unknown) =>
  apiFetch<T>(path, { method: 'PUT', body: JSON.stringify(data) })
export const del = (path: string) => apiFetch<null>(path, { method: 'DELETE' })
