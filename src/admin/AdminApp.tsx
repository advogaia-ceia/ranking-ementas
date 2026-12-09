import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, adminApi, adminToken } from '../api.ts'
import Documents from './Documents.tsx'
import Questions from './Questions.tsx'
import Results from './Results.tsx'
import Users from './Users.tsx'
import LogoutButton from '../LogoutButton.tsx'
import ThemeToggle from '../ThemeToggle.tsx'

const TABS = {
  documents: 'Inteiros teores e ementas',
  questions: 'Perguntas',
  users: 'Avaliadores e convites',
  results: 'Resultados',
} as const
type Tab = keyof typeof TABS

export default function AdminApp() {
  const [authed, setAuthed] = useState<boolean | null>(() => (adminToken.get() ? null : false))
  const [tab, setTab] = useState<Tab>(() => {
    const h = window.location.hash.slice(1)
    return h in TABS ? (h as Tab) : 'documents'
  })

  useEffect(() => {
    if (!adminToken.get()) return
    adminApi
      .get('/questions')
      .then(() => setAuthed(true))
      .catch(() => {
        adminToken.clear()
        setAuthed(false)
      })
  }, [])

  useEffect(() => {
    window.location.hash = tab
  }, [tab])

  if (authed === null) return <div className="center muted">Carregando…</div>
  if (!authed) return <AdminLogin onOk={() => setAuthed(true)} />

  return (
    <div className="shell admin">
      <header className="topbar">
        <strong>Admin · Avaliação de Ementas</strong>
        <nav className="admin-nav">
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <button
              key={t}
              className={`tab${t === tab ? ' active' : ''}`}
              onClick={() => setTab(t)}
            >
              {TABS[t]}
            </button>
          ))}
        </nav>
        <div className="spacer" />
        <ThemeToggle />
        <LogoutButton
          onLogout={() => {
            adminToken.clear()
            setAuthed(false)
          }}
        />
      </header>
      <main className="admin-main">
        {tab === 'documents' && <Documents />}
        {tab === 'questions' && <Questions />}
        {tab === 'users' && <Users />}
        {tab === 'results' && <Results />}
      </main>
    </div>
  )
}

function AdminLogin({ onOk }: { onOk: () => void }) {
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    adminToken.set(token)
    try {
      await adminApi.get('/questions')
      onOk()
    } catch (err) {
      adminToken.clear()
      setError(err instanceof ApiError && err.status === 401 ? 'Token inválido.' : (err as Error).message)
    }
  }

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <h1>Área administrativa</h1>
        <label className="field">
          <span>Token de admin</span>
          <input type="password" value={token} onChange={(e) => setToken(e.target.value)} autoFocus />
        </label>
        {error && <p className="error-text">{error}</p>}
        <button className="btn primary">Entrar</button>
      </form>
    </div>
  )
}
