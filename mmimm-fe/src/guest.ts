import type { Categories, Expense, Me } from './api'

export const GUEST_TOKEN = 'guest'
export const GUEST_ENABLED = import.meta.env.VITE_GUEST === 'true'
const KEY = 'mmimm.guest'

type Db = { me: Me; expenses: Expense[] }

const load = (): Db =>
  JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {
    me: { id: 'guest', email: 'guest@local', name: 'Guest', currency: 'USD', categories: null, globalCategories: null, group: null },
    expenses: [],
  }

export function guestFetch(method: string, path: string, body: any): { status: number; data?: unknown; detail?: unknown } {
  const db = load()
  const save = () => localStorage.setItem(KEY, JSON.stringify(db))
  const url = new URL(path, 'http://x')
  const p = url.pathname
  if (method === 'GET' && p === '/me') return { status: 200, data: db.me }
  if (method === 'PUT' && p === '/me/categories') {
    db.me.categories = body as Categories
    save()
    return { status: 200, data: db.me }
  }
  if (method === 'PUT' && p === '/categories') {
    db.me.globalCategories = body as Categories
    save()
    return { status: 200, data: db.me }
  }
  if (method === 'POST' && p === '/groups') {
    db.me.group = { id: 'guest-group', name: body.name, inviteCode: 'GUEST' }
    save()
    return { status: 200, data: db.me }
  }
  if (method === 'POST' && p === '/groups/join') return { status: 404, detail: 'Groups unavailable in guest mode' }
  if (method === 'GET' && p === '/expenses') {
    const from = url.searchParams.get('from') ?? ''
    const to = url.searchParams.get('to') ?? '￿'
    const data = db.expenses.filter((e) => e.date >= from && e.date <= to).sort((a, b) => b.date.localeCompare(a.date))
    return { status: 200, data }
  }
  if (method === 'POST' && p === '/expenses') {
    const e: Expense = { ...body, id: crypto.randomUUID(), user_id: db.me.id, currency: body.currency ?? db.me.currency }
    db.expenses.push(e)
    save()
    return { status: 200, data: e }
  }
  const m = p.match(/^\/expenses\/([^/]+)$/)
  const i = m ? db.expenses.findIndex((e) => e.id === m[1]) : -1
  if (m && i < 0) return { status: 404, detail: 'Not found' }
  if (m && method === 'PUT') {
    db.expenses[i] = { ...db.expenses[i], ...body, currency: body.currency ?? db.me.currency }
    save()
    return { status: 200, data: db.expenses[i] }
  }
  if (m && method === 'DELETE') {
    db.expenses.splice(i, 1)
    save()
    return { status: 200, data: null }
  }
  return { status: 404, detail: 'Not found' }
}
