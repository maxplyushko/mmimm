import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ApiError, type Categories, type Expense, type Kind, type Me, apiFetch, busy, getToken, optimistic, post, put, readCache, setToken, writeCache } from './api'
import ExpenseDialog, { type Adjust } from './ExpenseDialog'
import Ledger, { Summary } from './Ledger'
import { PRESETS, type Range, type RangeMode, mainCurrency, parse, rangeFor, rangeLabel, setGlyphs, shiftRange, signedAmount } from './lib'
import { GUEST_ENABLED, GUEST_TOKEN } from './guest'
import Stats from './Stats'
import { LOCALES, type Locale, getLocale, setLocale, t } from './i18n'

function useAuth() {
  const [authed, setAuthed] = useState(() => !!getToken())
  const login = (credential: string) => {
    setToken(credential)
    setAuthed(true)
  }
  const logout = () => {
    setToken(null)
    setAuthed(false)
  }
  return { authed, login, logout }
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
      <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.6 0 20.2 0 24s.9 7.4 2.6 10.8l7.9-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  )
}

function SignIn({ login }: { login: (credential: string) => void }) {
  const btn = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const init = () => {
      const g = (window as unknown as { google?: { accounts: { id: { initialize(o: unknown): void; renderButton(el: HTMLElement, o: unknown): void } } } }).google
      if (!g || !btn.current) return false
      g.accounts.id.initialize({ client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID, callback: (r: { credential: string }) => login(r.credential) })
      g.accounts.id.renderButton(btn.current, { type: 'standard', size: 'large', width: Math.min(400, btn.current.offsetWidth) })
      return true
    }
    if (init()) return
    const t = setInterval(() => init() && clearInterval(t), 100)
    return () => clearInterval(t)
  }, [login])
  return (
    <div className="auth">
      <div className="auth-bg" aria-hidden>
        <span className="orb orb-1" />
        <span className="orb orb-2" />
        <span className="orb orb-3" />
      </div>
      <div className="auth-body">
        <header className="auth-head">
          <h1 aria-label="MMiMM"><Logo /></h1>
          <p className="muted">{t('My Money is My Money')}</p>
        </header>
        <div className="auth-card">
          <p className="muted">{t('Sign in to continue')}</p>
          <div className="auth-btn g-wrap">
            <GoogleIcon />
            <span>{t('Sign in with Google')}</span>
            <div ref={btn} className="g-overlay" />
          </div>
          {GUEST_ENABLED && <button className="ghost" onClick={() => login(GUEST_TOKEN)}>{t('Continue as guest')}</button>}
        </div>
      </div>
    </div>
  )
}

function GroupPanel({ me, onChange }: { me: Me; onChange: (m: Me) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState('')
  const run = (path: string, data: unknown) => {
    setBusy(path)
    return post<Me>(path, data).then(onChange).catch((e) => setError(e instanceof ApiError ? String(e.detail) : String(e))).finally(() => setBusy(''))
  }
  const busyBtn = (path: string, label: string, data: unknown) => (
    <button aria-busy={busy === path} disabled={!!busy} onClick={() => void run(path, data)}>
      <span className={busy === path ? 'busy-label is-busy' : 'busy-label'}><span className="busy-text">{label}</span>{busy === path && <span className="spinner" aria-hidden="true" />}</span>
    </button>
  )
  if (me.group)
    return (
      <div className="group-card">
        <strong>{me.group.name}</strong>
        <button type="button" className="invite" onClick={() => void navigator.clipboard.writeText(me.group!.inviteCode).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500) })}>
          <span className="muted">{t('Invite code:')}</span>
          <code>{me.group.inviteCode}</code>
          <span className="copy" role="status">{copied ? t('Copied') : t('Copy')}</span>
        </button>
      </div>
    )
  return (
    <div className="group-form">
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('Group name / invite code')} />
      {busyBtn('/api/groups', t('Create'), { name: value })}
      {busyBtn('/api/groups/join', t('Join'), { code: value })}
      {error && <span className="error">{error}</span>}
    </div>
  )
}

function NameField({ name, onSave }: { name: string; onSave: (n: string) => Promise<unknown> }) {
  const [v, setV] = useState(name)
  const [err, setErr] = useState('')
  const save = () => {
    const n = v.trim()
    if (n === name) return
    void onSave(n).then((e) => typeof e === 'string' && setErr(e))
  }
  return (
    <label className="field">
      <span className="field-label">{t('Display name')}</span>
      <input value={v} maxLength={64} onChange={(e) => { setV(e.target.value); setErr('') }} onBlur={save} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
      {err && <span role="alert">{err}</span>}
    </label>
  )
}

function CategoryEditor({ categories, onSave }: { categories: Categories; onSave: (c: Categories) => Promise<string> }) {
  const [kind, setKind] = useState<Kind>('expense')
  const [draft, setDraft] = useState(categories)
  const [error, setError] = useState('')
  const rows = draft[kind]
  const edit = (next: Categories[Kind]) => setDraft({ ...draft, [kind]: next })
  const upd = (i: number, k: 0 | 1 | 2, v: string) =>
    edit(rows.map((r, j) => {
      if (j !== i) return r
      const n: [string, string, string] = [r[0], r[1], r[2] ?? '']
      n[k] = v
      return n
    }))
  const move = (i: number, d: number) => {
    const next = [...rows]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    edit(next)
  }
  const save = () => {
    setError('')
    void onSave(draft).then(setError)
  }
  return (
    <div className="cat-editor">
      <div className="segmented" role="radiogroup" aria-label={t('Category type')}>
        {(['expense', 'income'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
            {k === 'expense' ? t('Expense') : t('Income')}
          </button>
        ))}
      </div>
      {rows.map(([name, icon], i) => (
        <div className="cat-row" key={i}>
          <input className="cat-glyph" aria-label={t('Icon')} placeholder="🙂" maxLength={16} value={icon} onChange={(e) => upd(i, 1, e.target.value)} />
          <input aria-label={t('Category name')} placeholder={t('Name')} maxLength={64} value={name} onChange={(e) => upd(i, 0, e.target.value)} />
          <input aria-label={t('Russian name')} placeholder={t('Russian name')} maxLength={64} value={rows[i][2] ?? ''} onChange={(e) => upd(i, 2, e.target.value)} />
          <button type="button" className="ghost" aria-label={`${t('Move up')} ${name}`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
          <button type="button" className="ghost" aria-label={`${t('Move down')} ${name}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button type="button" className="ghost destructive-text" aria-label={`${t('Remove')} ${name}`} onClick={() => edit(rows.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <div className="cat-actions">
        <button type="button" className="ghost" disabled={rows.length >= 50} onClick={() => edit([...rows, ['', '', '']])}>{t('+ Add')}</button>
        <button type="button" className="primary" disabled={draft === categories} onClick={save}>{t('Save')}</button>
      </div>
      {error && <span className="error">{error}</span>}
    </div>
  )
}

const catCount = (c: Categories) => c.expense.length + c.income.length

type Tab = 'list' | 'stats' | 'account'
const MODES: [RangeMode, string][] = [
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['custom', 'Custom'],
]

const SCOPE_KEY = 'mmimm.defaultScope'
const PULL = 64

function Logo() {
  return (
    <span className="logo" aria-hidden="true">
      <span>MM</span><span className="logo-i"><b /><u /></span><span>MM</span>
    </span>
  )
}

function Coins() {
  return (
    <div className="coins" aria-hidden="true">
      {[0, 1, 2].map((i) => <i key={i} style={{ animationDelay: `${i * 0.16}s` }} />)}
    </div>
  )
}

function Home({ me, setMe, logout, onLocale }: { me: Me; setMe: (m: Me) => void; logout: () => void; onLocale: (l: Locale) => void }) {
  const [tab, setTab] = useState<Tab>('list')
  const [scope, setScope] = useState<'me' | 'group'>(() => (me.group && localStorage.getItem(SCOPE_KEY) === 'group' ? 'group' : 'me'))
  const [defaultScope, setDefaultScope] = useState(() => localStorage.getItem(SCOPE_KEY) ?? 'me')
  const [range, setRange] = useState<Range>(() => rangeFor('month', new Date()))
  const cacheKey = (s: string, r: Range) => `exp:${s}:${r.from}:${r.to}`
  const [items, setItems] = useState<Expense[]>(() => readCache<Expense[]>(cacheKey(scope, range)) ?? [])
  const [pickOpen, setPickOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [cap, setCap] = useState(Infinity)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const [adjust, setAdjust] = useState<Adjust | null>(null)
  const synced = useRef(false)
  const primed = useRef('')
  const touch = useRef<{ x: number; y: number; drag: boolean; top: boolean; pull?: boolean; armed?: boolean } | null>(null)
  const mainRef = useRef<HTMLElement>(null)
  const ptrRef = useRef<HTMLDivElement>(null)
  const reqId = useRef(0)
  const next = (dx: number) => (me.group ? (dx < 0 && scope === 'me' ? 'group' : dx > 0 && scope === 'group' ? 'me' : null) : null)

  const load = useCallback(() => {
    const id = ++reqId.current
    synced.current = false
    const k = cacheKey(scope, range)
    if (primed.current !== k) {
      const hit = readCache<Expense[]>(k)
      setItems(hit ?? [])
      setLoading(!hit)
    }
    primed.current = ''
    const url = (s: string) => `/api/expenses?${new URLSearchParams({ scope: s, from: range.from, to: range.to })}`
    const other = scope === 'me' ? 'group' : 'me'
    return apiFetch<Expense[]>(url(scope))
      .then((r) => {
        if (id !== reqId.current) return
        writeCache(cacheKey(scope, range), r)
        synced.current = true
        setItems(r)
        setError('')
        if (me.group && !readCache(cacheKey(other, range))) {
          apiFetch<Expense[]>(url(other)).then((o) => writeCache(cacheKey(other, range), o)).catch(() => {})
        }
      })
      .catch((e) => { if (id === reqId.current) setError(String(e)) })
      .finally(() => { if (id === reqId.current) setLoading(false) })
  }, [scope, range, me.group])
  useEffect(() => void load(), [load])
  const firstTab = useRef(true)
  useLayoutEffect(() => {
    if (firstTab.current) return void (firstTab.current = false)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) mainRef.current?.animate({ opacity: [0, 1] }, { duration: 180, easing: 'ease-out' })
  }, [tab])
  const loadRef = useRef(load)
  loadRef.current = load

  const commit = (prev: Expense | null, next: Partial<Expense> | null, req: () => Promise<unknown>) => {
    const x = next && ({ ...prev, ...next, id: prev?.id ?? `tmp:${Date.now()}`, user_id: me.id, user_name: me.name, pending: true } as Expense)
    const show = !!x && x.date >= range.from && x.date <= range.to && (scope === 'group' || !x.group_balance)
    const list = prev ? items.flatMap((i) => (i.id !== prev.id ? [i] : show ? [x!] : [])) : show ? [x!, ...items] : items
    const opt = list.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1))
    const key = cacheKey(scope, range)
    void optimistic(() => {
      setItems(opt)
      writeCache(key, opt)
    }, req, () => loadRef.current()).then((e) => e && setError(e))
  }

  const saveCats = (c: Categories) => {
    const prev = me
    return optimistic(() => {
      setMe({ ...me, globalCategories: c })
      return () => setMe(prev)
    }, () => put('/api/categories', c))
  }

  const saveName = (name: string) => {
    const prev = me
    return optimistic(() => {
      setMe({ ...me, name: name || me.name })
      return () => setMe(prev)
    }, () => put<Me>('/api/me', { name }).then((m) => { setMe(m); return m }))
  }

  const currency = mainCurrency(items) ?? me.currency
  const shared = me.globalCategories ?? PRESETS
  setGlyphs(shared)
  const inMain = items.filter((x) => x.currency === currency && !(scope === 'group' && x.kind === 'p2p'))
  const openAdjust = () => {
    if (!synced.current) return
    const net = inMain.filter((x) => scope === 'me' || !x.private).reduce((s, x) => s + signedAmount(x), 0)
    setAdjust({ net, group: scope === 'group', from: range.from, to: range.to })
  }
  const resetPull = () => {
    const el = mainRef.current!
    el.style.translate = ''
    ptrRef.current?.style.removeProperty('--pull')
  }

  return (
    <div className="app">
      <header className="top">
        <div className="top-row">
          <h1 aria-label="MMiMM"><Logo /></h1>
          {me.group && (
            <div className="scope" style={tab === 'account' ? { visibility: 'hidden' } : undefined} role="radiogroup" aria-label={t('Whose transactions')}>
              {(['me', 'group'] as const).map((s) => (
                <button key={s} role="radio" aria-checked={scope === s} className={scope === s ? 'on' : ''} onClick={() => setScope(s)}>
                  {s === 'me' ? t('Mine') : me.group!.name}
                </button>
              ))}
            </div>
          )}
        </div>
        {tab !== 'account' && (
          <>
            <div className="range">
              <button className="icon" aria-label={t('Previous period')} onClick={() => setRange(shiftRange(range, -1))}>‹</button>
              <button className="range-label" aria-live="polite" aria-expanded={pickOpen} onClick={() => setPickOpen(!pickOpen)}>{rangeLabel(range)}</button>
              <button className="icon" aria-label={t('Next period')} onClick={() => setRange(shiftRange(range, 1))}>›</button>
            </div>
            <div className={`picker${pickOpen ? ' on' : ''}`} inert={!pickOpen}><div className="modes" role="radiogroup" aria-label={t('Period length')}>
              {MODES.map(([m, label]) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={range.mode === m}
                  className={range.mode === m ? 'on' : ''}
                  onClick={() => setRange(m === 'custom' ? { ...range, mode: 'custom' } : rangeFor(m, parse(range.from)))}
                >
                  {t(label)}
                </button>
              ))}
            </div>
            <div className={`fold${range.mode === 'custom' ? '' : ' shut'}`} inert={range.mode !== 'custom'}>
              <div className="custom">
                <label>{t('From')} <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></label>
                <label>{t('To')} <input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></label>
              </div>
            </div></div>
          </>
        )}
        <div className={loading ? 'progress on' : 'progress'} aria-hidden="true" />
      </header>

      <main
        ref={mainRef}
        className={loading ? 'loading' : ''}
        onTouchStart={(e) => {
          const t = e.touches[0]
          touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, drag: false, top: window.scrollY <= 0 } : null
        }}
        onTouchMove={(e) => {
          const s = touch.current
          if (!s) return
          const dx = e.touches[0].clientX - s.x
          const dy = e.touches[0].clientY - s.y
          if (tab === 'account') return
          if (s.pull || (!s.drag && s.top && dy > 10 && dy > 1.5 * Math.abs(dx))) {
            s.pull = true
            const p = Math.max(0, Math.min(dy / 2.5, 96))
            mainRef.current!.style.translate = `0 ${p}px`
            ptrRef.current!.style.setProperty('--pull', String(Math.min(p / PULL, 1)))
            if (s.armed !== p >= PULL) {
              s.armed = p >= PULL
              if (s.armed) navigator.vibrate?.(10)
            }
            return
          }
          if (!s.drag && (Math.abs(dx) < 10 || Math.abs(dx) < 1.5 * Math.abs(dy))) return
          s.drag = true
          mainRef.current!.style.translate = `${next(dx) ? dx : dx / 4}px`
        }}
        onTouchEnd={async (e) => {
          const s = touch.current
          touch.current = null
          const el = mainRef.current
          if (s?.pull && el) {
            const p = parseFloat(el.style.translate.split(' ')[1]) || 0
            if (p >= PULL && !busy()) {
              void load()
              setLoading(true)
            }
            await el.animate({ translate: [`0 ${p}px`, '0 0'] }, { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }).finished
            resetPull()
            return
          }
          if (!s?.drag || !el) return
          const dx = e.changedTouches[0].clientX - s.x
          const target = next(dx)
          const go = Math.abs(dx) > 60 && !!target
          const w = window.innerWidth
          const out = dx < 0 ? -w : w
          const opts = { duration: 180, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'forwards' as const }
          const move = (from: number, to: number) => el.animate({ translate: [`${from}px`, `${to}px`] }, opts).finished
          const cur = parseFloat(el.style.translate) || 0
          if (!go) {
            await move(cur, 0)
            el.style.translate = ''
            el.getAnimations().forEach((a) => a.cancel())
            return
          }
          await move(cur, out)
          primed.current = cacheKey(target!, range)
          const hit = readCache<Expense[]>(primed.current)
          flushSync(() => {
            setScope(target!)
            setItems(hit ?? [])
            setLoading(!hit)
            setCap(30)
          })
          el.style.translate = ''
          el.getAnimations().forEach((a) => a.cancel())
          const full = () => setCap(Infinity)
          el.animate({ translate: [`${-out}px`, '0px'] }, { ...opts, fill: 'none' }).ready.then(full, full)
        }}
        onTouchCancel={() => {
          touch.current = null
          resetPull()
        }}
      >
        <div ref={ptrRef} className="ptr" aria-hidden="true">↻</div>
        {error && <p className="error" role="alert">{error}</p>}
        {tab !== 'account' && loading && !items.length && (
          <div className="skeleton" role="status" aria-label={t('Loading…')}>
            <div className="sk sk-summary" />
            {[0, 1, 2, 3].map((i) => <div key={i} className="sk sk-row" style={{ animationDelay: `${i * 0.12}s` }} />)}
          </div>
        )}
        {tab === 'list' && !(loading && !items.length) && (
          <>
            <Summary items={inMain} currency={currency} onAdjust={openAdjust} />
            <Ledger items={items.slice(0, cap)} me={me} showWho={scope === 'group'} onEdit={setEditing} />
          </>
        )}
        {tab === 'stats' && !(loading && !items.length) && <Stats items={items} currency={currency} range={range} />}
        {tab === 'account' && (
          <div className="account">
            <section className="profile">
              <span className="avatar" aria-hidden="true">{(me.name || me.email).trim().charAt(0).toUpperCase()}</span>
              <div className="ident">
                <strong>{me.name}</strong>
                <span>{me.email}</span>
              </div>
              <button className="logout" onClick={logout}>{t('Log out')}</button>
            </section>
            <section className="set">
              <h3>{t('Preferences')}</h3>
              <div className="card">
                <NameField name={me.name} onSave={saveName} />
                <div className="field">
                  <span className="field-label" id="lbl-lang">{t('Language')}</span>
                  <div className="segmented" role="radiogroup" aria-labelledby="lbl-lang">
                    {LOCALES.map(([l, label]) => (
                      <button key={l} type="button" role="radio" aria-checked={getLocale() === l} className={getLocale() === l ? 'on' : ''} onClick={() => onLocale(l)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {me.group && (
                  <div className="field">
                    <span className="field-label" id="lbl-view">{t('Default view')}</span>
                    <div className="segmented" role="radiogroup" aria-labelledby="lbl-view">
                      {(['me', 'group'] as const).map((s) => (
                        <button key={s} type="button" role="radio" aria-checked={defaultScope === s} className={defaultScope === s ? 'on' : ''}
                          onClick={() => { localStorage.setItem(SCOPE_KEY, s); setDefaultScope(s) }}>
                          {s === 'me' ? t('Mine') : me.group!.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
            <section className="set">
              <h3>{t('Shared group')}</h3>
              <div className="card"><GroupPanel me={me} onChange={setMe} /></div>
            </section>
            <section className="set">
              <h3>{t('Categories')}</h3>
              <div className="card flush">
                <details>
                  <summary><span>{t('Shared categories (everyone)')}</span><span className="muted">{catCount(shared)}</span></summary>
                  <CategoryEditor categories={shared} onSave={saveCats} />
                </details>
              </div>
            </section>
          </div>
        )}
      </main>

      {tab === 'list' && (
        <button className="fab" aria-label={t('Add transaction')} onClick={() => setEditing('new')}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
        </button>
      )}

      <nav className="tabs" aria-label={t('Sections')}>
        {(
          [
            ['stats', 'Report', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
            ['list', 'Transactions', 'M5 2h14v20l-3.5-2-3.5 2-3.5-2L5 22zM9 7h6M9 11h6M9 15h4'],
            ['account', 'Account', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'],
          ] as const
        ).map(([id, label, d]) => (
          <button key={id} aria-label={t(label)} title={t(label)} aria-current={tab === id ? 'page' : undefined} onClick={() => setTab(id)}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
          </button>
        ))}
      </nav>

      {editing && (
        <ExpenseDialog
          key={editing === 'new' ? 'new' : editing.id}
          item={editing === 'new' ? null : editing}
          groupScope={scope === 'group'}
          currency={currency}
          categories={shared}
          inGroup={!!me.group}
          onClose={() => setEditing(null)}
          onCommit={(next, req) => commit(editing === 'new' ? null : editing, next, req)}
        />
      )}
      {adjust !== null && (
        <ExpenseDialog
          key="adjust"
          item={null}
          adjust={adjust}
          currency={currency}
          categories={shared}
          inGroup={!!me.group}
          onClose={() => setAdjust(null)}
          onCommit={(next, req) => commit(null, next, req)}
        />
      )}
    </div>
  )
}

export default function App() {
  const { authed, login, logout } = useAuth()
  const [me, setMeState] = useState<Me | null>(() => (authed ? readCache<Me>('me') : null))
  const setMe = (m: Me) => {
    setMeState(m)
    writeCache('me', m)
  }
  const [, setTick] = useState(0)
  const onLocale = (l: Locale) => {
    setLocale(l)
    setTick((n) => n + 1)
  }
  useEffect(() => {
    if (authed)
      apiFetch<Me>('/api/me').then(setMe).catch((e) => {
        if (e instanceof ApiError && e.status === 401) logout()
      })
  }, [authed])
  if (!authed) return <SignIn login={login} />
  if (!me) return <div className="boot" role="status" aria-label={t('Loading…')}><Coins /></div>
  return <Home key={getLocale()} me={me} setMe={setMe} logout={logout} onLocale={onLocale} />
}
