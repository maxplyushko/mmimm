import { useEffect, useRef, useState } from 'react'
import type { Categories, Kind } from './api'
import { LOCALES, getLocale, t } from './i18n'
import { trOf } from './lib'

type Row = Categories[Kind][number]

export default function CategoriesDialog({ categories, onSave, onClose }: { categories: Categories; onSave: (c: Categories) => Promise<string>; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [kind, setKind] = useState<Kind>('expense')
  const [draft, setDraft] = useState(categories)
  const [open, setOpen] = useState(-1)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [asking, setAsking] = useState(false)
  const loc = getLocale()
  const langName = LOCALES.find(([l]) => l === loc)![1]
  const saved = new Map(Object.values(categories).flat().map(([n, , v]) => [n.toLowerCase(), trOf(v)[loc]]))
  const rows = draft[kind]
  const dirty = JSON.stringify(draft) !== JSON.stringify(categories)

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
  const back = () => (dirty ? setAsking(true) : dismiss())
  const edit = (next: Row[]) => setDraft({ ...draft, [kind]: next })
  const patch = (i: number, f: (r: Row) => Row) => edit(rows.map((r, j) => (j === i ? f(r) : r)))
  const move = (i: number, d: number) => {
    const next = [...rows]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    edit(next)
    setOpen(i + d)
  }
  const save = () => {
    setError('')
    setSaving(true)
    void onSave(draft).then((e) => {
      setSaving(false)
      if (e) setError(e)
      else dismiss()
    })
  }
  const pick = (k: Kind) => {
    setKind(k)
    setOpen(-1)
  }

  return (
    <dialog ref={ref} className="sheet cats" aria-labelledby="cats-title" onClose={onClose} onCancel={(e) => { e.preventDefault(); back() }}>
      <div className="cats-page">
        <header className="cats-head">
          <button type="button" className="ghost" aria-label={t('Back')} onClick={back}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <h2 id="cats-title">{t('Edit categories')}</h2>
        </header>
        <div className="segmented" role="radiogroup" aria-label={t('Category type')}>
          {(['expense', 'income'] as const).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => pick(k)}>
              {k === 'expense' ? t('Expense') : t('Income')} · {draft[k].length}
            </button>
          ))}
        </div>
        <ul className="cats-list">
          {rows.map(([name, icon, tr], i) => {
            const label = trOf(tr)[loc]
            const locked = !!saved.get(name.toLowerCase())
            return (
              <li key={i}>
                <button type="button" className="cats-row" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
                  <span className="cats-glyph" aria-hidden>{icon || name.trim().charAt(0).toUpperCase() || '·'}</span>
                  <span className="cats-names">
                    <strong>{name || <span className="muted">{t('Name')}</span>}</strong>
                    {label && <span className="muted">{label}</span>}
                  </span>
                  <svg className="cats-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M6 9l6 6 6-6" /></svg>
                </button>
                {open === i && (
                  <div className="cats-edit">
                    <div className="cats-pair">
                      <label className="field cats-icon">
                        <span className="field-label">{t('Icon')}</span>
                        <input className="cat-glyph" placeholder="🙂" maxLength={16} value={icon} onChange={(e) => patch(i, (r) => [r[0], e.target.value, r[2]])} />
                      </label>
                      <label className="field">
                        <span className="field-label">{t('Name')}</span>
                        <input autoFocus={!name} maxLength={64} value={name} onChange={(e) => patch(i, (r) => [e.target.value, r[1], r[2]])} />
                      </label>
                    </div>
                    <label className="field">
                      <span className="field-label">{t('Translation')} ({langName})</span>
                      <input maxLength={64} value={label ?? ''} disabled={locked} onChange={(e) => patch(i, (r) => [r[0], r[1], { ...trOf(r[2]), [loc]: e.target.value }])} />
                      {locked && <span className="muted cats-hint">{t('Saved translations cannot be changed')}</span>}
                    </label>
                    <div className="cats-tools">
                      <button type="button" className="ghost" aria-label={`${t('Move up')} ${name}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                      <button type="button" className="ghost" aria-label={`${t('Move down')} ${name}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>↓</button>
                      <button type="button" className="ghost destructive-text cats-remove" onClick={() => { edit(rows.filter((_, j) => j !== i)); setOpen(-1) }}>{t('Remove category')}</button>
                    </div>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
        <footer className="cats-bar">
          {error && <span className="error" role="alert">{error}</span>}
          {asking ? (
            <>
              <span className="cats-status">{t('Discard changes?')}</span>
              <div className="cats-actions">
                <button type="button" className="outline" onClick={() => setAsking(false)}>{t('Keep editing')}</button>
                <button type="button" className="destructive" onClick={dismiss}>{t('Discard')}</button>
              </div>
            </>
          ) : (
            <>
              {dirty && <span className="cats-status"><i aria-hidden />{t('Unsaved changes')}</span>}
              <div className="cats-actions">
                <button type="button" className="outline" disabled={rows.length >= 50} onClick={() => { edit([...rows, ['', '', {}]]); setOpen(rows.length) }}>{t('Add category')}</button>
                <button type="button" className="primary" disabled={!dirty || saving} aria-busy={saving} onClick={save}>{t('Save changes')}</button>
              </div>
            </>
          )}
        </footer>
      </div>
    </dialog>
  )
}
