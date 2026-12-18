import { useEffect, useRef, useState } from 'react'
import type { Expense, Kind, Me } from './api'
import { Category, Lock } from './Ledger'
import { t } from './i18n'
import { type Range, axisLabel, bucketsOf, catLabel, dayLabel, hue, money, rangeLabel } from './lib'

type Props = {
  cat: string
  kind: Kind
  pool: Expense[]
  total: number
  currency: string
  range: Range
  me: Me
  showWho: boolean
  onEdit: (x: Expense) => void
  onClose: () => void
}

export default function CategoryDetail({ cat, kind, pool, total, currency, range, me, showWho, onEdit, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [sort, setSort] = useState<'latest' | 'largest'>('latest')
  const [member, setMember] = useState<string | null>(null)
  useEffect(() => {
    const d = ref.current
    if (d && !d.open) d.showModal()
  }, [])
  const dismiss = () => {
    const d = ref.current
    if (!d || d.classList.contains('closing')) return
    d.classList.add('closing')
    setTimeout(onClose, 250)
  }

  const rows = pool.filter((x) => x.category === cat)
  const sum = rows.reduce((s, x) => s + Number(x.amount), 0)
  const biggest = Math.max(...rows.map((x) => Number(x.amount)))
  const { monthly, buckets } = bucketsOf(rows, range)
  const peak = buckets.reduce((a, b) => (b[1] > a[1] ? b : a))
  const peakMax = Math.max(peak[1], 1)
  const h = hue(cat)
  const tone = kind === 'income' ? 'in-text' : 'out-text'
  const sign = kind === 'income' ? '+' : '−'
  const author = (x: Expense) => x.user_name || (x.user_id === me.id ? me.name : '?')

  const byMember = new Map<string, { name: string; v: number }>()
  if (showWho)
    for (const x of rows) {
      const m = byMember.get(x.user_id) ?? { name: author(x), v: 0 }
      m.v += Number(x.amount)
      byMember.set(x.user_id, m)
    }
  const members = [...byMember].sort((a, b) => b[1].v - a[1].v)
  const shown = member && byMember.has(member) ? rows.filter((x) => x.user_id === member) : rows

  const days = new Map<string, Expense[]>()
  if (sort === 'latest') for (const x of shown) days.set(x.date, [...(days.get(x.date) ?? []), x])
  const groups: [string, Expense[]][] =
    sort === 'latest' ? [...days] : [['', [...shown].sort((a, b) => Number(b.amount) - Number(a.amount))]]

  const pct = Math.round((sum / total) * 100)
  const label = (x: Expense) => x.note || (x.peer_name ? `${t('Received from')} ${x.peer_name}` : catLabel(cat))

  return (
    <dialog ref={ref} className="sheet detail" style={{ ['--h' as string]: h }} aria-labelledby="detail-title" onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && dismiss()}
      onCancel={(e) => { e.preventDefault(); dismiss() }}>
      <div className="detail-body">
        <header className="detail-head">
          <Category name={cat} />
          <div>
            <h2 id="detail-title">{catLabel(cat)}</h2>
            <p className="muted">{kind === 'income' ? t('Income') : t('Spending')} · {rangeLabel(range)}</p>
          </div>
          <button type="button" className="icon" aria-label={t('Close')} onClick={dismiss}>×</button>
        </header>

        <div>
          <p className={`detail-total ${tone}`}>{sign}{money(sum, currency)}</p>
          <div className="share" aria-hidden><span style={{ width: `${(sum / total) * 100}%` }} /></div>
          <p className="muted note-sm">{pct < 1 ? '<1' : pct}% {kind === 'income' ? t('of all income') : t('of all spending')}</p>
        </div>

        <dl className="metrics">
          <div><dt>{t('Transactions')}</dt><dd>{rows.length}</dd></div>
          <div><dt>{t('Average')}</dt><dd>{money(sum / rows.length, currency)}</dd></div>
          <div><dt>{t('Largest')}</dt><dd>{money(biggest, currency)}</dd></div>
        </dl>

        {members.length > 0 && (
          <section>
            <h3>{kind === 'income' ? t('Received by') : t('Paid by')}</h3>
            <div className="m-stack" aria-hidden>
              {members.map(([id, m]) => <span key={id} style={{ flex: m.v, ['--h' as string]: hue(m.name) }} />)}
            </div>
            <ul className="m-list">
              {members.map(([id, m]) => (
                <li key={id}>
                  <button type="button" aria-pressed={member === id} onClick={() => setMember(member === id ? null : id)}>
                    <span className="m-av" aria-hidden style={{ ['--h' as string]: hue(m.name) }}>{m.name.trim()[0]?.toUpperCase()}</span>
                    <span className="m-name">{m.name}{id === me.id && ` (${t('you')})`}</span>
                    <span className="cat-val">{money(m.v, currency)}<small>{Math.round((m.v / sum) * 100)}%</small></span>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section>
          <div className="detail-row">
            <h3>{monthly ? t('By month') : t('By day')}</h3>
            <span className="muted note-sm">{t('Peak')} {axisLabel(peak[0])} · {money(peak[1], currency)}</span>
          </div>
          <div className="bars detail-bars" role="img" aria-label={`${t('Peak')} ${axisLabel(peak[0])}, ${money(peak[1], currency)}`}>
            {buckets.map(([k, v]) => (
              <span key={k} className={v ? 'hit' : ''} style={{ height: v ? `${Math.max((v / peakMax) * 100, 8)}%` : undefined }} />
            ))}
          </div>
          <div className="bars-axis muted">
            <span>{axisLabel(buckets[0][0])}</span>
            <span>{axisLabel(buckets.at(-1)![0])}</span>
          </div>
        </section>

        <section>
          <div className="detail-row">
            <h3>{member && byMember.has(member) ? `${byMember.get(member)!.name} · ${shown.length}/${rows.length}` : t('Transactions')}</h3>
            <div className="segmented" role="radiogroup" aria-label={t('Sort')}>
              {(['latest', 'largest'] as const).map((k) => (
                <button key={k} type="button" role="radio" aria-checked={sort === k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>
                  {k === 'latest' ? t('Latest') : t('Largest')}
                </button>
              ))}
            </div>
          </div>
          {groups.map(([day, list]) => (
            <div key={day || 'all'} className="day">
              {day && (
                <h3>
                  <span>{dayLabel(day)}</span>
                  <span className="day-total">{sign}{money(list.reduce((s, x) => s + Number(x.amount), 0), currency)}</span>
                </h3>
              )}
              <ul>
                {list.map((x) => {
                  const mine = x.user_id === me.id && !x.link_id && !x.pending
                  const sub = [showWho ? author(x) : '', sort === 'largest' ? dayLabel(x.date) : ''].filter(Boolean).join(' · ')
                  const body = (
                    <>
                      {showWho && <span className="m-av" aria-hidden style={{ ['--h' as string]: hue(author(x)) }}>{author(x).trim()[0]?.toUpperCase()}</span>}
                      <span className="tx-text">
                        <span className="tx-cat">
                          {label(x)}
                          {x.private && <span className="priv-tag" title={t('Hidden from group')}><Lock /><span className="sr-only">{t('Hidden from group')}</span></span>}
                        </span>
                        {sub && <span className="tx-note">{sub}</span>}
                        <span className="cat-bar" aria-hidden><span style={{ width: `${(Number(x.amount) / biggest) * 100}%` }} /></span>
                      </span>
                      <span className={`tx-amt ${tone}`}>{sign}{money(Number(x.amount), x.currency)}</span>
                    </>
                  )
                  return (
                    <li key={x.id}>
                      {mine ? (
                        <button type="button" className={`tx dtx${showWho ? ' who-col' : ''}`} onClick={() => onEdit(x)} aria-label={`${t('Edit')} ${label(x)} ${x.amount} ${x.currency}`}>{body}</button>
                      ) : (
                        <div className={`tx dtx readonly${showWho ? ' who-col' : ''}`} title={t('Added by a group member')}>{body}</div>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </section>
      </div>
    </dialog>
  )
}
