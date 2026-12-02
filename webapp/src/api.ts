const TOKEN_KEY = 'token'

export type Group = { id: string; name: string; inviteCode: string }
export type Me = { id: string; email: string; name: string; telegramLinked: boolean; currency: string; categories: Categories | null; globalCategories: Categories | null; group: Group | null }
export type Kind = 'expense' | 'income'
export type Categories = Record<Kind, [string, string][]>
export type Expense = {
  id: string
  user_id: string
  kind: Kind
  amount: string
  currency: string
  category: string
  note: string
  date: string
}

export class ApiError extends Error {
  constructor(public status: number, public detail: unknown) {
    super(typeof detail === 'string' ? detail : `HTTP ${status}`)
  }
}

export const getToken = () => localStorage.getItem(TOKEN_KEY)
export const setToken = (t: string | null) =>
  t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY)

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getToken()
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  })
  const body = res.status === 204 ? null : await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(res.status, body?.detail ?? null)
  return body as T
}

export const post = <T,>(path: string, data: unknown) =>
  apiFetch<T>(path, { method: 'POST', body: JSON.stringify(data) })

export const put = <T,>(path: string, data: unknown) =>
  apiFetch<T>(path, { method: 'PUT', body: JSON.stringify(data) })
export const del = (path: string) => apiFetch<null>(path, { method: 'DELETE' })
