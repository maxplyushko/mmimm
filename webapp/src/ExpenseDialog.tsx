import { type FormEvent, useEffect, useRef, useState } from 'react'
import { ApiError, type Expense, type Kind, del, post, put } from './api'
import { PRESETS, today } from './lib'

function errorText(e: unknown) {
  if (!(e instanceof ApiError)) return String(e)
  if (Array.isArray(e.detail)) return e.detail.map((d: { loc?: string[]; msg: string }) => `${d.loc?.at(-1) ?? ''}: ${d.msg}`).join('; ')
  return String(e.detail ?? e.message)
}

export default function ExpenseDialog({
  item,
  currency,
  onClose,
  onSaved,
}: {
  item: Expense | null
  currency: string
  onClose: () => void
  onSaved: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState<Kind>(item?.kind ?? 'expense')
  const [amount, setAmount] = useState(item?.amount ?? '')
  const [category, setCategory] = useState(item?.category ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [date, setDate] = useState(item?.date ?? today())
  const [cur, setCur] = useState(item?.currency ?? currency)
  const [busy, setBusy] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const d = ref.current
    if (!d || d.open) return
    d.showModal()
    if (!item) d.querySelector<HTMLInputElement>('input[type=number]')?.focus()
  }, [item])

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
      onSaved()
    } catch (e) {
      setError(errorText(e))
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const body = { kind, amount, category, note, date, currency: cur || null }
    void run(() => (item ? put(`/api/expenses/${item.id}`, body) : post('/api/expenses', body)))
  }

  return (
    <dialog ref={ref} className={`sheet ${kind}`} onClose={onClose} aria-labelledby="sheet-title">
      <form onSubmit={submit}>
        <header className="sheet-head">
          <button type="button" className="ghost" onClick={onClose}>Cancel</button>
          <h2 id="sheet-title">{item ? 'Edit transaction' : 'New transaction'}</h2>
          <button className="primary" disabled={busy || !amount || !category.trim()}>Save</button>
        </header>

        <div className="segmented" role="radiogroup" aria-label="Type">
          {(['expense', 'income'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'expense' ? 'Expense' : 'Income'}
            </button>
          ))}
        </div>

        <label className="amount-field">
          <span className="sr-only">Amount</span>
          <span className="sign" aria-hidden>{kind === 'expense' ? '−' : '+'}</span>
          <input
            inputMode="decimal"
            type="number"
            step="0.01"
            min="0.01"
            placeholder="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <input
            className="cur"
            aria-label="Currency"
            maxLength={3}
            placeholder="CUR"
            value={cur}
            onChange={(e) => setCur(e.target.value.toUpperCase())}
          />
        </label>

        <fieldset className="field">
          <legend>Category</legend>
          <div className="chips">
            {PRESETS[kind].map(([name, g]) => (
              <button
                key={name}
                type="button"
                className={category.toLowerCase() === name.toLowerCase() ? 'chip on' : 'chip'}
                onClick={() => setCategory(name)}
              >
                <span aria-hidden>{g}</span> {name}
              </button>
            ))}
          </div>
          <input aria-label="Category name" placeholder="Or type your own" maxLength={64} value={category} onChange={(e) => setCategory(e.target.value)} />
        </fieldset>

        <div className="two">
          <label className="field">
            <span>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="field">
            <span>Note</span>
            <input placeholder="Optional" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>

        {error && <p className="error" role="alert">{error}</p>}

        {item && (
          <div className="danger-zone">
            {confirmDelete ? (
              <>
                <span>Delete this transaction?</span>
                <button type="button" className="ghost" onClick={() => setConfirmDelete(false)}>Keep</button>
                <button type="button" className="destructive" disabled={busy} onClick={() => void run(() => del(`/api/expenses/${item.id}`))}>
                  Delete
                </button>
              </>
            ) : (
              <button type="button" className="ghost destructive-text" onClick={() => setConfirmDelete(true)}>Delete transaction</button>
            )}
          </div>
        )}
      </form>
    </dialog>
  )
}
