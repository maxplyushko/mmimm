import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, type Categories, type Expense, type Kind, type Me, apiFetch, getToken, post, put, setToken } from './api'
import ExpenseDialog from './ExpenseDialog'
import Ledger, { Summary } from './Ledger'
import { NONE, PRESETS, mergeCategories, type Range, type RangeMode, mainCurrency, parse, rangeFor, rangeLabel, setGlyphs, shiftRange } from './lib'
import Stats from './Stats'

type Tg = { initData: string; openLink?(url: string): void; ready?(): void }
const tg = (window as unknown as { Telegram?: { WebApp?: Tg } }).Telegram?.WebApp
const tgInitData = tg?.initData || ''

function useAuth() {
  const [authed, setAuthed] = useState(() => {
    const m = location.hash.match(/token=([^&]+)/)
    if (m) {
      setToken(m[1])
      history.replaceState(null, '', location.pathname)
    }
    return !!getToken()
  })
  const [linkToken, setLinkToken] = useState<string | null>(null)
  const [error, setError] = useState('')

  const tgLogin = useCallback(async () => {
    setError('')
    try {
      const r = await post<{ token: string }>('/api/auth/telegram', { initData: tgInitData })
      setToken(r.token)
      setAuthed(true)
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setLinkToken((e.detail as { linkToken: string }).linkToken)
      } else setError(String(e))
    }
  }, [])

  useEffect(() => {
    tg?.ready?.()
    if (!authed && tgInitData) void tgLogin()
  }, [authed, tgLogin])

  const logout = () => {
    setToken(null)
    setAuthed(false)
  }
  const guestLogin = async () => {
    try {
      setToken((await post<{ token: string }>('/api/auth/guest', {})).token)
      setAuthed(true)
    } catch (e) {
      setError(String(e))
    }
  }
  return { authed, linkToken, error, tgLogin, guestLogin, logout }
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  )
}

function SignIn({
  linkToken,
  error,
  retry,
  guest,
}: {
  linkToken: string | null
  error: string
  retry: () => void
  guest: () => void
}) {
  const url = linkToken
    ? `${location.origin}/api/auth/google/start?mode=tg&link=${encodeURIComponent(linkToken)}`
    : '/api/auth/google/start?mode=web'
  const [guestEnabled, setGuestEnabled] = useState(false)
  useEffect(() => {
    apiFetch<{ enabled: boolean }>('/api/auth/guest').then((r) => setGuestEnabled(r.enabled), () => {})
  }, [])
  return (
    <div className="auth">
      <div className="auth-bg" aria-hidden>
        <span className="orb orb-1" />
        <span className="orb orb-2" />
        <span className="orb orb-3" />
      </div>
      <div className="auth-body">
        <header className="auth-head">
          <h1>MMiMM</h1>
          <p className="muted">My Money is My Money</p>
        </header>
        <div className="auth-card">
          <p className="muted">{linkToken ? 'Sign in with Google once to link Telegram' : 'Sign in to continue'}</p>
          {tgInitData && !linkToken ? (
            <p>Signing in…</p>
          ) : linkToken ? (
            <>
              <button className="auth-btn" onClick={() => (tg?.openLink ? tg.openLink(url) : (location.href = url))}><GoogleMark />Sign in with Google</button>
              <button className="ghost" onClick={retry}>I've signed in</button>
            </>
          ) : (
            <a className="auth-btn" href={url}><GoogleMark />Sign in with Google</a>
          )}
          {guestEnabled && !tgInitData && (
            <>
              <div className="auth-or"><span>or</span></div>
              <button className="auth-btn" onClick={guest}>Continue as guest</button>
            </>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  )
}

function GroupPanel({ me, onChange }: { me: Me; onChange: (m: Me) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const run = (path: string, data: unknown) =>
    post<Me>(path, data).then(onChange).catch((e) => setError(e instanceof ApiError ? String(e.detail) : String(e)))
  if (me.group)
    return (
      <p>
        {me.group.name}
        <br />
        <span className="muted">Invite code: <code>{me.group.inviteCode}</code></span>
      </p>
    )
  return (
    <div className="group-form">
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Group name / invite code" />
      <button onClick={() => run('/api/groups', { name: value })}>Create</button>
      <button onClick={() => run('/api/groups/join', { code: value })}>Join</button>
      {error && <span className="error">{error}</span>}
    </div>
  )
}

function CategoryEditor({ categories, defaults, path, onChange }: { categories: Categories; defaults: Categories; path: string; onChange: (m: Me) => void }) {
  const [kind, setKind] = useState<Kind>('expense')
  const [draft, setDraft] = useState(categories)
  const [error, setError] = useState('')
  const rows = draft[kind]
  const edit = (next: [string, string][]) => setDraft({ ...draft, [kind]: next })
  const save = () =>
    put<Me>(path, draft)
      .then((m) => {
        setError('')
        onChange(m)
      })
      .catch((e) => setError(e instanceof ApiError ? JSON.stringify(e.detail) : String(e)))
  return (
    <div className="cat-editor">
      <div className="segmented" role="radiogroup" aria-label="Category type">
        {(['expense', 'income'] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
            {k === 'expense' ? 'Expense' : 'Income'}
          </button>
        ))}
      </div>
      {rows.map(([name, icon], i) => (
        <div className="cat-row" key={i}>
          <input className="cat-glyph" aria-label="Icon" placeholder="🙂" maxLength={16} value={icon} onChange={(e) => edit(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} />
          <input aria-label="Category name" placeholder="Name" maxLength={64} value={name} onChange={(e) => edit(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} />
          <button type="button" className="ghost destructive-text" aria-label={`Remove ${name}`} onClick={() => edit(rows.filter((_, j) => j !== i))}>✕</button>
        </div>
      ))}
      <div className="cat-actions">
        <button type="button" className="ghost" disabled={rows.length >= 50} onClick={() => edit([...rows, ['', '']])}>+ Add</button>
        <button type="button" className="ghost" onClick={() => setDraft(defaults)}>Reset</button>
        <button type="button" className="primary" disabled={draft === categories} onClick={save}>Save</button>
      </div>
      {error && <span className="error">{error}</span>}
    </div>
  )
}

type Tab = 'list' | 'stats' | 'account'
const TABS: Tab[] = ['stats', 'list', 'account']
const MODES: [RangeMode, string][] = [
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['custom', 'Custom'],
]

const SCOPE_KEY = 'mmimm.defaultScope'

function Home({ me, setMe, logout }: { me: Me; setMe: (m: Me) => void; logout: () => void }) {
  const [tab, setTab] = useState<Tab>('list')
  const [scope, setScope] = useState<'me' | 'group'>(() => (me.group && localStorage.getItem(SCOPE_KEY) === 'group' ? 'group' : 'me'))
  const [defaultScope, setDefaultScope] = useState(() => localStorage.getItem(SCOPE_KEY) ?? 'me')
  const [range, setRange] = useState<Range>(() => rangeFor('month', new Date()))
  const [items, setItems] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)

  const load = useCallback(() => {
    setLoading(true)
    const q = new URLSearchParams({ scope, from: range.from, to: range.to })
    return apiFetch<Expense[]>(`/api/expenses?${q}`)
      .then((r) => {
        setItems(r)
        setError('')
      })
      .catch((e) => setError(String(e)))
      .finally(() => setLoading(false))
  }, [scope, range])
  useEffect(() => void load(), [load])

  const currency = mainCurrency(items) ?? me.currency
  const shared = me.globalCategories ?? PRESETS
  const categories = mergeCategories(me.categories ?? NONE, shared)
  setGlyphs(categories)
  const inMain = items.filter((x) => x.currency === currency)

  return (
    <div className="app">
      <header className="top">
        <div className="top-row">
          <h1>MMiMM</h1>
          {me.group && (
            <div className="scope" role="radiogroup" aria-label="Whose transactions">
              {(['me', 'group'] as const).map((s) => (
                <button key={s} role="radio" aria-checked={scope === s} className={scope === s ? 'on' : ''} onClick={() => setScope(s)}>
                  {s === 'me' ? 'Mine' : me.group!.name}
                </button>
              ))}
            </div>
          )}
        </div>
        {tab !== 'account' && (
          <>
            <div className="range">
              <button className="icon" aria-label="Previous period" onClick={() => setRange(shiftRange(range, -1))}>‹</button>
              <span className="range-label" aria-live="polite">{rangeLabel(range)}</span>
              <button className="icon" aria-label="Next period" onClick={() => setRange(shiftRange(range, 1))}>›</button>
            </div>
            <div className="modes" role="radiogroup" aria-label="Period length">
              {MODES.map(([m, label]) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={range.mode === m}
                  className={range.mode === m ? 'on' : ''}
                  onClick={() => setRange(m === 'custom' ? { ...range, mode: 'custom' } : rangeFor(m, parse(range.from)))}
                >
                  {label}
                </button>
              ))}
            </div>
            {range.mode === 'custom' && (
              <div className="custom">
                <label>From <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></label>
                <label>To <input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></label>
              </div>
            )}
          </>
        )}
      </header>

      <main
        className={loading ? 'loading' : ''}
        onTouchStart={(e) => {
          const t = e.touches[0]
          touch.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null
        }}
        onTouchEnd={(e) => {
          const s = touch.current
          touch.current = null
          if (!s) return
          const t = e.changedTouches[0]
          const dx = t.clientX - s.x
          if (Math.abs(dx) < 60 || Math.abs(dx) < 2 * Math.abs(t.clientY - s.y)) return
          const i = TABS.indexOf(tab) + (dx < 0 ? 1 : -1)
          if (i >= 0 && i < TABS.length) setTab(TABS[i])
        }}
      >
        {error && <p className="error" role="alert">{error}</p>}
        {tab === 'list' && (
          <>
            <Summary items={inMain} currency={currency} />
            <Ledger items={items} me={me} onEdit={setEditing} />
          </>
        )}
        {tab === 'stats' && <Stats items={items} currency={currency} range={range} />}
        {tab === 'account' && (
          <div className="account">
            <p><strong>{me.name}</strong><br /><span className="muted">{me.email}</span></p>
            <h3>Shared group</h3>
            <GroupPanel me={me} onChange={setMe} />
            {me.group && (
              <>
                <h3>Default view</h3>
                <div className="segmented" role="radiogroup" aria-label="Default view">
                  {(['me', 'group'] as const).map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={defaultScope === s} className={defaultScope === s ? 'on' : ''}
                      onClick={() => { localStorage.setItem(SCOPE_KEY, s); setDefaultScope(s) }}>
                      {s === 'me' ? 'Mine' : me.group!.name}
                    </button>
                  ))}
                </div>
              </>
            )}
            <h3>My categories</h3>
            <CategoryEditor categories={me.categories ?? NONE} defaults={NONE} path="/api/me/categories" onChange={setMe} />
            <h3>Shared categories (everyone)</h3>
            <CategoryEditor categories={shared} defaults={PRESETS} path="/api/categories" onChange={setMe} />
            <button className="ghost destructive-text" onClick={logout}>Log out</button>
          </div>
        )}
      </main>

      {tab === 'list' && (
        <button className="fab" aria-label="Add transaction" onClick={() => setEditing('new')}>
          <svg viewBox="0 0 24 24" aria-hidden><path d="M12 5v14M5 12h14" /></svg>
        </button>
      )}

      <nav className="tabs" aria-label="Sections">
        {(
          [
            ['stats', 'Report', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
            ['list', 'Transactions', 'M5 2h14v20l-3.5-2-3.5 2-3.5-2L5 22zM9 7h6M9 11h6M9 15h4'],
            ['account', 'Account', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0'],
          ] as const
        ).map(([t, label, d]) => (
          <button key={t} aria-label={label} title={label} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
            <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
          </button>
        ))}
      </nav>

      {editing && (
        <ExpenseDialog
          key={editing === 'new' ? 'new' : editing.id}
          item={editing === 'new' ? null : editing}
          currency={currency}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            void load()
          }}
        />
      )}
    </div>
  )
}

export default function App() {
  const { authed, linkToken, error, tgLogin, guestLogin, logout } = useAuth()
  const [me, setMe] = useState<Me | null>(null)
  useEffect(() => {
    if (authed)
      apiFetch<Me>('/api/me').then(setMe).catch((e) => {
        if (e instanceof ApiError && e.status === 401) logout()
      })
  }, [authed])
  if (!authed) return <SignIn linkToken={linkToken} error={error} retry={tgLogin} guest={guestLogin} />
  if (!me) return <p className="boot">Loading…</p>
  return <Home me={me} setMe={setMe} logout={logout} />
}
