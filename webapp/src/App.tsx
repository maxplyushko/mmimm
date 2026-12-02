import { type FormEvent, useCallback, useEffect, useState } from 'react'
import { ApiError, type Expense, type Me, apiFetch, getToken, post, setToken } from './api'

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
  return { authed, linkToken, error, tgLogin, logout }
}

function SignIn({ linkToken, error, retry }: { linkToken: string | null; error: string; retry: () => void }) {
  const url = linkToken
    ? `${location.origin}/api/auth/google/start?mode=tg&link=${encodeURIComponent(linkToken)}`
    : '/api/auth/google/start?mode=web'
  return (
    <div>
      <h1>My Money</h1>
      {error && <p className="error">{error}</p>}
      {linkToken ? (
        <>
          <p>Sign in with Google once to link Telegram.</p>
          <button onClick={() => (tg?.openLink ? tg.openLink(url) : (location.href = url))}>Sign in with Google</button>
          <button onClick={retry}>I've signed in</button>
        </>
      ) : tgInitData ? (
        <p>Signing in…</p>
      ) : (
        <a href={url}><button>Sign in with Google</button></a>
      )}
    </div>
  )
}

function Expenses({ me }: { me: Me }) {
  const [scope, setScope] = useState<'me' | 'group'>('me')
  const [items, setItems] = useState<Expense[]>([])
  const [error, setError] = useState('')
  const load = useCallback(
    () => apiFetch<Expense[]>(`/api/expenses?scope=${scope}`).then(setItems).catch((e) => setError(String(e))),
    [scope],
  )
  useEffect(() => void load(), [load])

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const f = new FormData(form)
    setError('')
    try {
      await post('/api/expenses', {
        amount: f.get('amount'),
        currency: f.get('currency') || null,
        category: f.get('category'),
        note: f.get('note'),
        date: f.get('date') || null,
      })
      form.reset()
      await load()
    } catch (err) {
      setError(err instanceof ApiError ? JSON.stringify(err.detail) : String(err))
    }
  }

  return (
    <>
      <form onSubmit={submit}>
        <input name="amount" type="number" step="0.01" min="0.01" placeholder="Amount" required />
        <input name="currency" maxLength={3} placeholder="Currency (default)" />
        <input name="category" placeholder="Category" required />
        <input name="note" placeholder="Note" />
        <input name="date" type="date" />
        <button>Save expense</button>
      </form>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <select value={scope} onChange={(e) => setScope(e.target.value as 'me' | 'group')}>
          <option value="me">Mine</option>
          {me.group && <option value="group">Group</option>}
        </select>
      </div>
      <ul>
        {items.map((x) => (
          <li key={x.id}>
            <span>
              {x.category} <span className="muted">{x.note} · {x.date}</span>
            </span>
            <b>{x.amount} {x.currency}</b>
          </li>
        ))}
      </ul>
    </>
  )
}

function GroupPanel({ me, onChange }: { me: Me; onChange: (m: Me) => void }) {
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const run = (path: string, data: unknown) =>
    post<Me>(path, data).then(onChange).catch((e) => setError(e instanceof ApiError ? String(e.detail) : String(e)))
  if (me.group)
    return <p className="muted">Group: {me.group.name} · invite code: {me.group.inviteCode}</p>
  return (
    <div className="row">
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Group name / invite code" />
      <button onClick={() => run('/api/groups', { name: value })}>Create</button>
      <button onClick={() => run('/api/groups/join', { code: value })}>Join</button>
      {error && <span className="error">{error}</span>}
    </div>
  )
}

export default function App() {
  const { authed, linkToken, error, tgLogin, logout } = useAuth()
  const [me, setMe] = useState<Me | null>(null)
  useEffect(() => {
    if (authed)
      apiFetch<Me>('/api/me').then(setMe).catch((e) => {
        if (e instanceof ApiError && e.status === 401) logout()
      })
  }, [authed])
  if (!authed) return <SignIn linkToken={linkToken} error={error} retry={tgLogin} />
  if (!me) return <p>Loading…</p>
  return (
    <div>
      <div className="row">
        <h1>My Money</h1>
        <button onClick={logout}>Log out</button>
      </div>
      <GroupPanel me={me} onChange={setMe} />
      <Expenses me={me} />
    </div>
  )
}
