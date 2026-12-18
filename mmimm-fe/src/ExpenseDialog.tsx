import { type FormEvent, type ReactNode, type PointerEvent, type TouchEvent, useEffect, useRef, useState } from 'react'
import { apiFetch, type Categories, type Expense, type Kind, type Member, del, post, put } from './api'
import { t } from './i18n'
import { Category, Lock, People } from './Ledger'
import { ADJUST, catLabel, today } from './lib'

export type Adjust = { net: number; group: boolean; from: string; to: string }

const LIMIT = 8

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className={checked ? 'priv on' : 'priv'}>
      <input type="checkbox" role="switch" aria-describedby="priv-help" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  )
}

export default function ExpenseDialog({
  item,
  currency,
  categories,
  onAddCategory,
  inGroup,
  groupScope,
  adjust,
  onClose,
  onCommit,
}: {
  item: Expense | null
  adjust?: Adjust
  currency: string
  categories: Categories
  onAddCategory: (kind: Kind, row: Categories[Kind][number]) => Promise<string>
  inGroup: boolean
  groupScope?: boolean
  onClose: () => void
  onCommit: (next: Partial<Expense> | null, req: () => Promise<unknown>) => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState<Expense['kind']>(item?.kind ?? 'expense')
  const [to, setTo] = useState(item?.peer_id ?? '')
  const [members, setMembers] = useState<Member[]>([])
  const [amount, setAmount] = useState(item?.amount ?? '')
  const [category, setCategory] = useState(item?.category ?? categories.expense[0]?.[0] ?? '')
  const [note, setNote] = useState(item?.note ?? '')
  const [date, setDate] = useState(() => {
    const d = item?.date ?? today()
    return !adjust ? d : d < adjust.from ? adjust.from : d > adjust.to ? adjust.to : d
  })
  const [cur, setCur] = useState(item?.currency ?? currency)
  const [priv, setPriv] = useState(item?.private ?? false)
  const [gb, setGb] = useState(item ? item.group_balance ?? false : !!groupScope)
  const [hint, setHint] = useState(() => (item || localStorage.getItem('hint-seen') ? 0 : 1))
  const [hintFor, setHintFor] = useState<'gb' | 'priv' | 'both'>('both')
  useEffect(() => {
    if (!hint) return
    localStorage.setItem('hint-seen', '1')
    const id = setTimeout(() => setHint(0), 1200)
    return () => clearTimeout(id)
  }, [hint])
  const [expanded, setExpanded] = useState(false)
  const [newCat, setNewCat] = useState<{ icon: string; name: string; error: string; busy: boolean } | null>(null)
  const catRef = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (newCat && !catRef.current?.open) catRef.current?.showModal()
  }, [newCat])
  const addCategory = (e: FormEvent) => {
    e.preventDefault()
    if (!newCat || kind === 'p2p') return
    const name = newCat.name.trim()
    setNewCat({ ...newCat, error: '', busy: true })
    void onAddCategory(kind, [name, newCat.icon.trim(), {}]).then((err) => {
      if (err) return setNewCat((c) => c && { ...c, error: err, busy: false })
      setCategory(name)
      setNewCat(null)
    })
  }
  const [confirmDelete, setConfirmDelete] = useState(false)
  const dragY = useRef<number | null>(null)
  const downOnBackdrop = useRef(false)

  const p2p = kind === 'p2p'
  const list = p2p ? [] : categories[kind]
  const ci = list.findIndex(([n]) => n.toLowerCase() === category.toLowerCase())
  const shown = expanded || list.length <= LIMIT ? list : ci >= LIMIT ? [...list.slice(0, LIMIT - 1), list[ci]] : list.slice(0, LIMIT)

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

  const touchY = useRef<number | null>(null)
  const onTouchStart = (e: TouchEvent<HTMLDialogElement>) => {
    const d = e.currentTarget
    const t = e.target as HTMLElement
    touchY.current = e.touches.length === 1 && d.scrollTop === 0 && !t.closest('.sheet-head, input, textarea, select') ? e.touches[0].clientY : null
  }
  const onTouchMove = (e: TouchEvent<HTMLDialogElement>) => {
    if (touchY.current === null) return
    const d = e.currentTarget
    const dy = e.touches[0].clientY - touchY.current
    if (dy <= 0 || d.scrollTop > 0) {
      if (dy <= 0) touchY.current = null
      return
    }
    d.style.transition = 'none'
    d.style.translate = `0 ${dy}px`
  }
  const onTouchEnd = (e: TouchEvent<HTMLDialogElement>) => {
    if (touchY.current === null) return
    const dy = e.changedTouches[0].clientY - touchY.current
    touchY.current = null
    if (dy > 80) return dismiss()
    e.currentTarget.style.transition = e.currentTarget.style.translate = ''
  }

  useEffect(() => {
    if (inGroup) apiFetch<Member[]>('/api/groups/members').then((m) => { setMembers(m); setTo((v) => v || m[0]?.id || '') }, () => {})
  }, [inGroup])

  useEffect(() => {
    const d = ref.current
    if (!d || d.open) return
    d.showModal()
    if (!item) d.querySelector<HTMLInputElement>('input[type=number]')?.focus({ preventScroll: true })
    const vv = window.visualViewport
    if (!vv) return
    const place = () => {
      d.style.height = `${vv.height}px`
      d.style.top = `${vv.offsetTop}px`
    }
    const fit = () => {
      place()
      const a = document.activeElement
      if (a && d.contains(a)) a.scrollIntoView({ block: 'nearest' })
    }
    place()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', place)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', place)
    }
  }, [item])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (adjust) {
      const delta = Math.round((Number(amount) - adjust.net) * 100) / 100
      if (!delta) return dismiss()
      const body = { kind: delta > 0 ? 'income' as const : 'expense' as const, amount: String(Math.abs(delta)), category: ADJUST, note, date, currency, private: false, group_balance: adjust.group }
      onCommit(body, () => post('/api/expenses', body))
      return dismiss()
    }
    const body = { kind, to: p2p ? to : undefined, amount, category, note, date, currency: cur || null, private: inGroup && priv, group_balance: inGroup && gb }
    onCommit(
      { ...body, currency: cur || currency, peer_id: body.to, peer_name: p2p ? members.find((m) => m.id === to)?.name : undefined },
      () => (item ? put(`/api/expenses/${item.id}`, body) : post('/api/expenses', body)),
    )
    dismiss()
  }

  return (
    <dialog ref={ref} className={`sheet ${kind}`} onClose={onClose} aria-labelledby="sheet-title"
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
      onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
      onClick={(e) => e.target === e.currentTarget && downOnBackdrop.current && dismiss()}
      onCancel={(e) => { e.preventDefault(); dismiss() }}>
      <form onSubmit={submit}>
        <header className="sheet-head">
          <button type="button" className="ghost" onClick={dismiss}>{t('Cancel')}</button>
          <h2 id="sheet-title">{adjust ? t('Adjust balance') : item ? t('Edit transaction') : t('New transaction')}</h2>
          <button className="primary" disabled={!amount || (!adjust && (p2p ? !to : !category.trim()))}>{t('Save')}</button>
        </header>

        {!adjust && <div className="segmented" role="radiogroup" aria-label={t('Type')}>
          {(item ? (p2p ? ['p2p'] : ['expense', 'income']) : inGroup ? ['expense', 'income', 'p2p'] : ['expense', 'income']).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => { setKind(k as Expense['kind']); if (!item && k !== 'p2p') setCategory(categories[k as 'expense' | 'income']?.[0]?.[0] ?? '') }}>
              {k === 'expense' ? t('Expense') : k === 'income' ? t('Income') : t('Transfer')}
            </button>
          ))}
        </div>}

        <label className="amount-field">
          <span className="sr-only">{adjust ? t('New balance') : t('Amount')}</span>
          {!adjust && <span className="sign" aria-hidden>{kind === 'income' ? '+' : '−'}</span>}
          <input
            inputMode={adjust ? undefined : 'decimal'}
            type="number"
            step="0.01"
            min={adjust ? undefined : '0.01'}
            placeholder={adjust ? String(Math.round(adjust.net * 100) / 100) : '0'}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <input
            className="cur"
            aria-label={t('Currency')}
            maxLength={3}
            placeholder="CUR"
            value={adjust ? currency : cur}
            readOnly={!!adjust}
            onChange={(e) => setCur(e.target.value.toUpperCase())}
          />
        </label>

        {inGroup && !adjust && (
          <div className="priv-row">
            <div className="priv-pills">
              <Toggle checked={gb} onChange={(v) => { setGb(v); setHintFor('gb'); setHint((h) => h + 1) }}><People />{t('Group balance')}</Toggle>
              <Toggle checked={priv} onChange={(v) => { setPriv(v); setHintFor('priv'); setHint((h) => h + 1) }}><Lock />{t('Only me')}</Toggle>
            </div>
            <span id="priv-help" className={hint ? 'muted hint' : 'muted hint gone'}>
              {[hintFor !== 'priv' && (gb ? t('Counted in group balance') : t('Counted in own balance')), hintFor !== 'gb' && (priv ? t('Hidden from group') : t('Visible to group'))].filter(Boolean).join(' · ')}
            </span>
          </div>
        )}

        {adjust ? null : p2p ? (
          <label className="field">
            <span>{t('Recipient')}</span>
            <select value={to} onChange={(e) => setTo(e.target.value)} required>
              <option value="" disabled />
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
        ) : (
        <div className="field" role="group" aria-labelledby="cat-label">
          <div className="cat-head">
            <span id="cat-label">{t('Category')}</span>
            <button type="button" className="cat-add" aria-label={t('Add category')} title={t('Add category')} onClick={() => setNewCat({ icon: '', name: '', error: '', busy: false })}>+ {t('Add')}</button>
          </div>
          <div className="cat-grid" role="radiogroup" aria-label={t('Category')}>
            {shown.map(([name, g]) => (
              <label key={name} className={category.toLowerCase() === name.toLowerCase() ? 'cat-tile on' : 'cat-tile'}>
                <input type="radio" name="category" value={name} checked={category.toLowerCase() === name.toLowerCase()} onChange={() => setCategory(name)} />
                <Category name={name} />
                <span className="cat-name">{catLabel(name)}</span>
              </label>
            ))}
          </div>
          {list.length > LIMIT && (
            <button type="button" className="ghost more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
              {expanded ? t('Show fewer') : `${t('Show all')} (${list.length})`}
            </button>
          )}
        </div>
        )}

        <div className="two">
          <label className="field">
            <span>{t('Date')}</span>
            <input type="date" value={date} min={adjust?.from} max={adjust?.to} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="field">
            <span>{t('Note')}</span>
            <input enterKeyHint="done" placeholder={t('Optional')} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        </div>

        {item && (
          <div className="danger-zone">
            {confirmDelete ? (
              <>
                <span>{t('Delete this transaction?')}</span>
                <button type="button" className="ghost" onClick={() => setConfirmDelete(false)}>{t('Keep')}</button>
                <button type="button" className="destructive" onClick={() => { onCommit(null, () => del(`/api/expenses/${item.id}`)); dismiss() }}>{t('Delete')}</button>
              </>
            ) : (
              <button type="button" className="ghost destructive-text" onClick={() => setConfirmDelete(true)}>{t('Delete transaction')}</button>
            )}
          </div>
        )}
      </form>
      {newCat && (
        <dialog ref={catRef} className="mini" aria-labelledby="new-cat-title" onClose={() => setNewCat(null)}
          onPointerDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => e.target === e.currentTarget && setNewCat(null)}>
          <form onSubmit={addCategory}>
            <h2 id="new-cat-title">{t('New category')}</h2>
            <div className="cats-pair">
              <label className="field cats-icon">
                <span className="field-label">{t('Icon')}</span>
                <input className="cat-glyph" placeholder={newCat.name.trim().charAt(0).toUpperCase() || '·'} maxLength={16} value={newCat.icon} onChange={(e) => setNewCat({ ...newCat, icon: e.target.value })} />
              </label>
              <label className="field">
                <span className="field-label">{t('Name')}</span>
                <input autoFocus maxLength={64} value={newCat.name} onChange={(e) => setNewCat({ ...newCat, name: e.target.value })} />
              </label>
            </div>
            {newCat.error && <span className="error" role="alert">{newCat.error}</span>}
            <div className="mini-actions">
              <button type="button" className="outline" onClick={() => setNewCat(null)}>{t('Cancel')}</button>
              <button className="primary" disabled={!newCat.name.trim() || newCat.busy} aria-busy={newCat.busy}>{t('Save')}</button>
            </div>
          </form>
        </dialog>
      )}
    </dialog>
  )
}
