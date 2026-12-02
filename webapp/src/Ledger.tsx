import type { Expense, Me } from './api'
import { dayLabel, glyph, hue, money, signedAmount } from './lib'

export function Summary({ items, currency }: { items: Expense[]; currency: string }) {
  const inflow = items.filter((x) => x.kind === 'income').reduce((s, x) => s + Number(x.amount), 0)
  const outflow = items.filter((x) => x.kind !== 'income').reduce((s, x) => s + Number(x.amount), 0)
  const net = inflow - outflow
  const share = inflow + outflow ? (inflow / (inflow + outflow)) * 100 : 50
  return (
    <section className="summary" aria-label="Period summary">
      <p className="net-label">Net for this period</p>
      <p className={`net ${net < 0 ? 'neg' : ''}`}>{money(net, currency, true)}</p>
      <div className="split" aria-hidden style={{ ['--share' as string]: `${share}%` }}>
        <span className="in" />
        <span className="out" />
      </div>
      <dl className="flows">
        <div>
          <dt>Income</dt>
          <dd className="in-text">{money(inflow, currency)}</dd>
        </div>
        <div>
          <dt>Spent</dt>
          <dd className="out-text">{money(outflow, currency)}</dd>
        </div>
      </dl>
    </section>
  )
}

export function Category({ name }: { name: string }) {
  return (
    <span className="cat-icon" aria-hidden style={{ ['--h' as string]: hue(name) }}>
      {glyph(name)}
    </span>
  )
}

export default function Ledger({ items, me, onEdit }: { items: Expense[]; me: Me; onEdit: (x: Expense) => void }) {
  if (!items.length)
    return (
      <div className="empty">
        <p>No transactions in this period.</p>
        <p className="muted">Tap + to record what you spent or earned.</p>
      </div>
    )
  const days = new Map<string, Expense[]>()
  for (const x of items) days.set(x.date, [...(days.get(x.date) ?? []), x])
  return (
    <div className="days">
      {[...days].map(([day, list]) => {
        const totals = new Map<string, number>()
        for (const x of list) totals.set(x.currency, (totals.get(x.currency) ?? 0) + signedAmount(x))
        return (
          <section key={day} className="day">
            <h3>
              <span>{dayLabel(day)}</span>
              <span className="day-total">{[...totals].map(([c, v]) => money(v, c, true)).join('  ')}</span>
            </h3>
            <ul>
              {list.map((x) => {
                const mine = x.user_id === me.id
                const body = (
                  <>
                    <Category name={x.category} />
                    <span className="tx-text">
                      <span className="tx-cat">{x.category}</span>
                      {x.note && <span className="tx-note">{x.note}</span>}
                    </span>
                    <span className={`tx-amt ${x.kind === 'income' ? 'in-text' : ''}`}>{money(signedAmount(x), x.currency, true)}</span>
                  </>
                )
                return (
                  <li key={x.id}>
                    {mine ? (
                      <button className="tx" onClick={() => onEdit(x)} aria-label={`Edit ${x.category} ${x.amount} ${x.currency}`}>
                        {body}
                      </button>
                    ) : (
                      <div className="tx readonly" title="Added by a group member">{body}</div>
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
