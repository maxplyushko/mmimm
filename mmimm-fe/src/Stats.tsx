import { useState } from 'react'
import type { Expense, Kind } from './api'
import { otherCurrencyNote, getLocale, t } from './i18n'
import { Category } from './Ledger'
import { ADJUST, type Range, catLabel, hue, money, parse } from './lib'

const axisLabel = (key: string) =>
  key.length === 7
    ? parse(`${key}-01`).toLocaleDateString(getLocale(), { month: 'short', year: 'numeric' })
    : parse(key).toLocaleDateString(getLocale(), { month: 'short', day: 'numeric' })

export default function Stats({ items, currency, range }: { items: Expense[]; currency: string; range: Range }) {
  const [kind, setKind] = useState<Kind>('expense')
  const pool = items.filter((x) => x.currency === currency && (x.kind ?? 'expense') === kind && x.category !== ADJUST)
  const skipped = items.filter((x) => x.currency !== currency).length
  const total = pool.reduce((s, x) => s + Number(x.amount), 0)

  const byCat = new Map<string, number>()
  for (const x of pool) byCat.set(x.category, (byCat.get(x.category) ?? 0) + Number(x.amount))
  const cats = [...byCat].sort((a, b) => b[1] - a[1])

  const spanDays = (parse(range.to).getTime() - parse(range.from).getTime()) / 86400000
  const monthly = spanDays > 45
  const buckets: [string, number][] = []
  const cursor = parse(range.from)
  const end = parse(range.to)
  while (cursor <= end) {
    const key = monthly
      ? `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`
      : `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`
    buckets.push([key, 0])
    if (monthly) cursor.setMonth(cursor.getMonth() + 1, 1)
    else cursor.setDate(cursor.getDate() + 1)
  }
  const index = new Map(buckets.map(([k], i) => [k, i]))
  for (const x of pool) {
    const i = index.get(monthly ? x.date.slice(0, 7) : x.date)
    if (i !== undefined) buckets[i][1] += Number(x.amount)
  }
  const peak = Math.max(...buckets.map((b) => b[1]), 1)

  let offset = 0
  return (
    <div className="stats">
      <div className="segmented" role="radiogroup" aria-label={t('Show')}>
        {(['expense', 'income'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
            {k === 'expense' ? t('Spending') : t('Income')}
          </button>
        ))}
      </div>

      {!pool.length ? (
        <div className="empty">
          <p>{kind === 'expense' ? t('No spending in this period.') : t('No income in this period.')}</p>
        </div>
      ) : (
        <>
          <figure className="donut">
            <svg viewBox="0 0 42 42" role="img" aria-label={kind === 'expense' ? t('Spending by category') : t('Income by category')}>
              <circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--line)" strokeWidth="6" />
              {cats.map(([name, v]) => {
                const pct = (v / total) * 100
                const seg = (
                  <circle
                    key={name}
                    cx="21"
                    cy="21"
                    r="15.915"
                    fill="none"
                    stroke={`oklch(0.68 0.13 ${hue(name)})`}
                    strokeWidth="6"
                    strokeDasharray={`${Math.max(pct - 0.6, 0.1)} ${100 - Math.max(pct - 0.6, 0.1)}`}
                    strokeDashoffset={25 - offset}
                  />
                )
                offset += pct
                return seg
              })}
            </svg>
            <figcaption>
              <span className="muted">{t('Total')}</span>
              <strong>{money(total, currency)}</strong>
            </figcaption>
          </figure>

          <ul className="cat-list">
            {cats.map(([name, v]) => (
              <li key={name}>
                <Category name={name} />
                <span className="cat-name">{catLabel(name)}</span>
                <span className="cat-bar" aria-hidden>
                  <span style={{ width: `${(v / cats[0][1]) * 100}%`, background: `oklch(0.68 0.13 ${hue(name)})` }} />
                </span>
                <span className="cat-val">
                  {money(v, currency)}
                  <small>{Math.round((v / total) * 100)}%</small>
                </span>
              </li>
            ))}
          </ul>

          <section className="bars-wrap">
            <h3>{monthly ? t('By month') : t('By day')}</h3>
            <div className={`bars ${kind}`} role="img" aria-label={t(`${kind === 'expense' ? 'Spending' : 'Income'} per ${monthly ? 'month' : 'day'}`)}>
              {buckets.map(([k, v]) => (
                <span key={k} title={`${k}: ${money(v, currency)}`} style={{ height: `${(v / peak) * 100}%` }} />
              ))}
            </div>
            <div className="bars-axis muted">
              <span>{axisLabel(buckets[0][0])}</span>
              <span>{axisLabel(buckets.at(-1)![0])}</span>
            </div>
          </section>
        </>
      )}
      {skipped > 0 && <p className="muted note">{otherCurrencyNote(skipped)}</p>}
    </div>
  )
}
