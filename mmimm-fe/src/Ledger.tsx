import { type PointerEvent, useRef, useState } from 'react'
import type { Expense, Me } from './api'
import { t } from './i18n'
import { catLabel, dayLabel, glyph, hue, money, signedAmount } from './lib'

export function Summary({ items, currency, onAdjust }: { items: Expense[]; currency: string; onAdjust: () => void }) {
  const inflow = items.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
  const outflow = items.filter((x) => x.kind !== 'income').reduce((s, x) => s + Number(x.amount), 0)
  const net = inflow - outflow
  const [open, setOpen] = useState(() => localStorage.getItem('summary-open') !== '0')
  const toggle = () => { localStorage.setItem('summary-open', open ? '0' : '1'); setOpen(!open) }
  const share = inflow + outflow ? (inflow / (inflow + outflow)) * 100 : 50
  const timer = useRef(0)
  const held = useRef(false)
  const start = useRef({ x: 0, y: 0 })
  const release = () => clearTimeout(timer.current)
  const press = (e: PointerEvent) => {
    held.current = false
    start.current = { x: e.clientX, y: e.clientY }
    timer.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(10); onAdjust() }, 500)
  }
  return (
    <section className={`summary${open ? '' : ' compact'}`} aria-label={t('Period summary')}
      onClick={() => (held.current ? (held.current = false) : toggle())}
      onPointerDown={press} onPointerUp={release}
      onPointerMove={(e) => Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 8 && release()} onPointerLeave={release} onPointerCancel={release}
      onContextMenu={(e) => e.preventDefault()}>
      <button className="net-label" aria-expanded={open}>{t('Current balance')} {open ? '▴' : '▾'}</button>
      <p className={`net ${net <= 0 ? 'neg' : ''}`}>{(net <= 0 ? '−' : '') + money(net, currency)}</p>
      <div className="split" aria-hidden style={{ ['--share' as string]: `${share}%` }}>
        <span className="in" />
        <span className="out" />
      </div>
      <div className="fold" inert={!open}>
        <dl className="flows">
          <div>
            <dt>{t('Income')}</dt>
            <dd className="in-text">{money(inflow, currency)}</dd>
          </div>
          <div>
            <dt>{t('Spent')}</dt>
            <dd className="out-text">{money(outflow, currency)}</dd>
          </div>
        </dl>
      </div>
    </section>
  )
}

export function Lock() {
  return (
    <svg className="lock" viewBox="0 0 16 16" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  )
}

export function People() {
  return (
    <svg className="lock" viewBox="0 0 16 16" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="6" cy="5.5" r="2.5" />
      <path d="M1.5 14a4.5 4.5 0 0 1 9 0" />
      <path d="M10.5 3.2a2.5 2.5 0 0 1 0 4.6M12 10a4.5 4.5 0 0 1 2.5 4" />
    </svg>
  )
}

export function Category({ name }: { name: string }) {
  return (
    <span className="cat-icon" aria-hidden style={{ ['--h' as string]: hue(name) }}>
      {glyph(name)}
    </span>
  )
}

export default function Ledger({ items, me, showWho, onEdit }: { items: Expense[]; me: Me; showWho: boolean; onEdit: (x: Expense) => void }) {
  if (!items.length)
    return (
      <div className="empty">
        <p>{t('No transactions in this period.')}</p>
        <p className="muted">{t('Tap + to record what you spent or earned.')}</p>
      </div>
    )
  const days = new Map<string, Expense[]>()
  for (const x of items) {
    const list = days.get(x.date)
    if (list) list.push(x)
    else days.set(x.date, [x])
  }
  return (
    <div className="days">
      {[...days].map(([day, list]) => {
        const totals = new Map<string, number>()
        for (const x of list) if (!(showWho && x.kind === 'p2p')) totals.set(x.currency, (totals.get(x.currency) ?? 0) + signedAmount(x))
        return (
          <section key={day} className="day">
            <h3>
              <span>{dayLabel(day)}</span>
              <span className="day-total">{[...totals].map(([c, v]) => money(v, c, true)).join('  ')}</span>
            </h3>
            <ul>
              {list.map((x) => {
                const mine = x.user_id === me.id && !x.link_id && !x.pending
                const xfer = x.kind === 'p2p' || !!x.link_id
                const author = x.user_name || (mine ? me.name : '?')
                const body = (
                  <>
                    <span className="tx-icon">
                      <Category name={x.category} />
                      {showWho && (
                        <span className="who" aria-hidden style={{ ['--h' as string]: hue(author) }}>
                          {author.trim()[0]?.toUpperCase()}
                        </span>
                      )}
                    </span>
                    <span className="tx-text">
                      <span className="tx-cat">
                        {xfer ? t('Transfer') : catLabel(x.category)}
                        {x.private && (
                          <span className="priv-tag" title={t('Hidden from group')}>
                            <Lock />
                            <span className="sr-only">{t('Hidden from group')}</span>
                          </span>
                        )}
                      </span>
                      {xfer && x.peer_name && <span className="tx-note">{x.kind === 'p2p' ? t('Sent to') : t('Received from')} {x.peer_name}</span>}
                      {x.note && <span className="tx-note">{x.note}</span>}
                      {showWho && <span className="sr-only">{t('Added by')} {author}</span>}
                    </span>
                    <span className={`tx-amt ${x.kind === 'income' ? 'in-text' : 'out-text'}`}>{showWho && x.kind === 'p2p' ? money(Number(x.amount), x.currency) : money(signedAmount(x), x.currency, true)}</span>
                  </>
                )
                return (
                  <li key={x.id}>
                    {mine ? (
                      <button className="tx" onClick={() => onEdit(x)} aria-label={`${t('Edit')} ${xfer ? t('Transfer') : catLabel(x.category)} ${x.amount} ${x.currency}`}>
                        {body}
                      </button>
                    ) : (
                      x.pending
                        ? <div className="tx pending" aria-busy="true" title={t('Saving…')}>{body}</div>
                        : <div className="tx readonly" title={t('Added by a group member')}>{body}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
