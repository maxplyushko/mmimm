import type { Categories, Expense, Translations } from './api'
import { getLocale, t } from './i18n'

export type RangeMode = 'month' | 'week' | 'year' | 'custom'
export type Range = { mode: RangeMode; from: string; to: string }

const pad = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export const today = () => iso(new Date())

export function rangeFor(mode: RangeMode, anchor: Date): Range {
  const y = anchor.getFullYear()
  const m = anchor.getMonth()
  if (mode === 'year') return { mode, from: iso(new Date(y, 0, 1)), to: iso(new Date(y, 11, 31)) }
  if (mode === 'week') {
    const start = new Date(y, m, anchor.getDate() - ((anchor.getDay() + 6) % 7))
    return { mode, from: iso(start), to: iso(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)) }
  }
  return { mode: mode === 'custom' ? 'custom' : 'month', from: iso(new Date(y, m, 1)), to: iso(new Date(y, m + 1, 0)) }
}

export function shiftRange(r: Range, dir: 1 | -1): Range {
  const from = parse(r.from)
  if (r.mode === 'month') return rangeFor('month', new Date(from.getFullYear(), from.getMonth() + dir, 1))
  if (r.mode === 'year') return rangeFor('year', new Date(from.getFullYear() + dir, 0, 1))
  const span = Math.round((parse(r.to).getTime() - from.getTime()) / 86400000) + 1
  const move = (s: string) => {
    const d = parse(s)
    return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() + span * dir))
  }
  return { ...r, from: move(r.from), to: move(r.to) }
}

export function rangeLabel(r: Range) {
  const from = parse(r.from)
  if (r.mode === 'month') return from.toLocaleDateString(getLocale(), { month: 'long', year: 'numeric' })
  if (r.mode === 'year') return String(from.getFullYear())
  const short = (d: Date) => d.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })
  return `${short(from)} – ${short(parse(r.to))}`
}

export function dayLabel(s: string) {
  const diff = Math.round((parse(today()).getTime() - parse(s).getTime()) / 86400000)
  if (diff === 0) return t('Today')
  if (diff === 1) return t('Yesterday')
  return parse(s).toLocaleDateString(getLocale(), { weekday: 'long', month: 'short', day: 'numeric' })
}

const fmts = new Map<string, Intl.NumberFormat>()
export function money(amount: number, currency: string, signed = false) {
  const k = `${getLocale()}|${currency}`
  let f = fmts.get(k)
  if (!f) fmts.set(k, (f = new Intl.NumberFormat(getLocale(), { style: 'currency', currency, maximumFractionDigits: 2 })))
  const text = f.format(Math.abs(amount))
  if (!signed || amount === 0) return text
  return (amount > 0 ? '+' : '−') + text
}

export const signedAmount = (x: Expense) => (x.kind === 'income' ? 1 : -1) * Number(x.amount)

export function mainCurrency(items: Expense[]) {
  const counts = new Map<string, number>()
  for (const x of items) counts.set(x.currency, (counts.get(x.currency) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export const PRESETS: Categories = {
  expense: [
    ['Food', '🍜', 'Еда'],
    ['Groceries', '🥦', 'Продукты'],
    ['Transport', '🚌', 'Транспорт'],
    ['Home', '🏠', 'Дом'],
    ['Bills', '🧾', 'Счета'],
    ['Shopping', '🛍️', 'Покупки'],
    ['Health', '💊', 'Здоровье'],
    ['Fun', '🎬', 'Развлечения'],
    ['Travel', '✈️', 'Путешествия'],
    ['Gifts', '🎁', 'Подарки'],
  ],
  income: [
    ['Salary', '💼', 'Зарплата'],
    ['Freelance', '🧑‍💻', 'Фриланс'],
    ['Gift', '🎁', 'Подарок'],
    ['Interest', '📈', 'Проценты'],
    ['Refund', '↩️', 'Возврат'],
  ],
}
const glyphMap = (c: Categories) => Object.values(c).flat().filter(([, g]) => g).map(([n, g]) => [n.toLowerCase(), g] as const)
const TRANSFER = ['transfer', '💸'] as const
export const ADJUST = 'Balance adjusted'
const ADJ = ['balance adjusted', '⚖️'] as const
let GLYPHS = new Map([...glyphMap(PRESETS), TRANSFER, ADJ])
export const trOf = (v?: string | Translations): Translations => (typeof v === 'string' ? (v ? { ru: v } : {}) : v ?? {})
const trMap = (c: Categories) => Object.values(c).flat().map(([n, , v]) => [n.toLowerCase(), trOf(v)] as const).filter(([, v]) => Object.keys(v).length)
const ADJ_TR = ['balance adjusted', { ru: 'Баланс скорректирован' }] as const
let TRS = new Map<string, Translations>([...trMap(PRESETS), ADJ_TR])
export const setGlyphs = (c: Categories) => {
  GLYPHS = new Map([...glyphMap(PRESETS), ...glyphMap(c), TRANSFER, ADJ])
  TRS = new Map([...trMap(PRESETS), ...trMap(c), ADJ_TR])
}
export const catLabel = (name: string) => TRS.get(name.toLowerCase())?.[getLocale()] ?? name
export const glyph = (category: string) => GLYPHS.get(category.toLowerCase()) ?? category.trim().charAt(0).toUpperCase()

const HUES = [12, 200, 140, 40, 280, 330, 90, 240, 170, 60]
export function hue(category: string) {
  let h = 0
  for (const c of category.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return HUES[h % HUES.length]
}

export const axisLabel = (key: string) =>
  key.length === 7
    ? parse(`${key}-01`).toLocaleDateString(getLocale(), { month: 'short', year: 'numeric' })
    : parse(key).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })

export function bucketsOf(pool: Expense[], range: Range) {
  const monthly = (parse(range.to).getTime() - parse(range.from).getTime()) / 86400000 > 45
  const buckets: [string, number][] = []
  const cursor = parse(range.from)
  const end = parse(range.to)
  while (cursor <= end) {
    const key = monthly ? iso(cursor).slice(0, 7) : iso(cursor)
    buckets.push([key, 0])
    if (monthly) cursor.setMonth(cursor.getMonth() + 1, 1)
    else cursor.setDate(cursor.getDate() + 1)
  }
  const index = new Map(buckets.map(([k], i) => [k, i]))
  for (const x of pool) {
    const i = index.get(monthly ? x.date.slice(0, 7) : x.date)
    if (i !== undefined) buckets[i][1] += Number(x.amount)
  }
  return { monthly, buckets }
}
