import { type FormEvent, type PointerEvent, useEffect, useRef, useState } from 'react'
import { ApiError, type Categories, type Expense, type Kind, del, post, put } from './api'
import { today } from './lib'

function errorText(e: unknown) {
  if (!(e instanceof ApiError)) return String(e)
  if (Array.isArray(e.detail)) return e.detail.map((d: { loc?: string[]; msg: string }) => `${d.loc?.at(-1) ?? ''}: ${d.msg}`).join('; ')
  return String(e.detail ?? e.message)
}

export default function ExpenseDialog({
  item,
  currency,
  categories,
  onClose,
  onSaved,
}: {
  item: Expense | null
  currency: string
  categories: Categories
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
  const dragY = useRef<number | null>(null)
  const downOnBackdrop = useRef(false)

  const dismiss = () => {
    const d = ref.current
    if (!d || d.classList.contains('closing')) return
    d.classList.add('closing')
    d.style.transition = d.style.translate = ''
    setTimeout(onClose, 250)
  }

  const onPointerDown = (e: PointerEvent<HTMLDialogElement>) => {
    const d = e.currentTarget
    downOnBackdrop.current = e.target === d
    if (!downOnBackdrop.current && e.clientY - d.getBoundingClientRect().top < 56) dragY.current = e.clientY
  }
  const onPointerMove = (e: PointerEvent<HTMLDialogElement>) => {
    if (dragY.current === null) return
    const d = e.currentTarget
    const dy = Math.max(0, e.clientY - dragY.current)
    if (dy > 4 && !d.hasPointerCapture(e.pointerId)) d.setPointerCapture(e.pointerId)
    d.style.transition = 'none'
    d.style.translate = `0 ${dy}px`
  }
  const onPointerUp = (e: PointerEvent<HTMLDialogElement>) => {
    if (dragY.current === null) return
    const dy = e.clientY - dragY.current
    dragY.current = null
    if (dy > 80) return dismiss()
    e.currentTarget.style.transition = e.currentTarget.style.translate = ''
  }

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
    <dialog ref={ref} className={`sheet ${kind}`} onClose={onClose} aria-labelledby="sheet-title"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onClick={(e) => e.target === e.currentTarget && downOnBackdrop.current && dismiss()}
      onCancel={(e) => { e.preventDefault(); dismiss() }}>
      <form onSubmit={submit}>
        <header className="sheet-head">
          <button type="button" className="ghost" onClick={dismiss}>Cancel</button>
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
            {categories[kind].slice(0, 4).map(([name, g]) => (
              <button
                key={name}
                type="button"
                className={category.toLowerCase() === name.toLowerCase() ? 'chip on' : 'chip'}
                onClick={() => setCategory(name)}
              >
                <span aria-hidden>{g}</span> {name}
              </button>
            ))}
            {categories[kind].length > 4 && (() => {
              const hit = categories[kind].slice(4).find(([name]) => name.toLowerCase() === category.toLowerCase())
              return (
                <select
                  aria-label="More categories"
                  className={hit ? 'chip on' : 'chip'}
                  value={hit?.[0] ?? ''}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  <option value="" disabled>More…</option>
                  {categories[kind].slice(4).map(([name, g]) => (
                    <option key={name} value={name}>{g} {name}</option>
                  ))}
                </select>
              )
            })()}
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
