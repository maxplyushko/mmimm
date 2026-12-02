import { useCallback, useEffect, useState } from 'react'
import { ApiError, type Expense, type Me, apiFetch, getToken, post, setToken } from './api'
import ExpenseDialog from './ExpenseDialog'
import Ledger, { Summary } from './Ledger'
import { type Range, type RangeMode, mainCurrency, parse, rangeFor, rangeLabel, shiftRange } from './lib'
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

type Tab = 'list' | 'stats' | 'account'
const MODES: [RangeMode, string][] = [
  ['week', 'Week'],
  ['month', 'Month'],
  ['year', 'Year'],
  ['custom', 'Custom'],
]

function Home({ me, setMe, logout }: { me: Me; setMe: (m: Me) => void; logout: () => void }) {
  const [tab, setTab] = useState<Tab>('list')
  const [scope, setScope] = useState<'me' | 'group'>('me')
  const [range, setRange] = useState<Range>(() => rangeFor('month', new Date()))
  const [items, setItems] = useState<Expense[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Expense | 'new' | null>(null)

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

      <main className={loading ? 'loading' : ''}>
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
            ['list', 'Transactions'],
            ['stats', 'Report'],
            ['account', 'Account'],
          ] as const
        ).map(([t, label]) => (
          <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>
            {label}
          </button>
        ))}
      </nav>

      {editing && (
        <ExpenseDialog
          key={editing === 'new' ? 'new' : editing.id}
          item={editing === 'new' ? null : editing}
          currency={currency}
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
