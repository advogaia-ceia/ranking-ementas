import { useCallback, useEffect, useState } from 'react'
import { ApiError, api, userCode, type Progress, type User } from '../api.ts'
import EvaluationScreen from './EvaluationScreen.tsx'
import NameForm from './NameForm.tsx'


export default function EvaluatorApp() {
  const [user, setUser] = useState<User | null>(null)
  const [progress, setProgress] = useState<Progress>({ total: 0, done: 0, steps_total: 0, steps_done: 0 })
  const [openAccess, setOpenAccess] = useState(true)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const refreshMe = useCallback(async () => {
    const me = await api.me()
    setUser(me.user)
    setProgress(me.progress)
  }, [])

  useEffect(() => {
    ;(async () => {
      try {
        // Link de convite ou link pessoal: /?c=<código>
        const params = new URLSearchParams(window.location.search)
        const fromUrl = params.get('c')
        if (fromUrl) {
          userCode.set(fromUrl)
          window.history.replaceState(null, '', window.location.pathname)
        }
        const [config] = await Promise.all([api.config(), userCode.get() ? refreshMe() : null])
        setOpenAccess(config.openAccess)
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          userCode.clear()
          setError('Este link de acesso é inválido ou foi removido.')
        } else setError((err as Error).message)
      } finally {
        setLoading(false)
      }
    })()
  }, [refreshMe])

  const logout = () => {
    userCode.clear()
    setUser(null)
  }

  if (loading) return <div className="center muted">Carregando…</div>

  // Sem código: acesso aberto pede só o nome.
  if (!user) {
    if (!openAccess) {
      return (
        <div className="center">
          <div className="card login">
            <h1>Avaliação de Ementas</h1>
            <p className={error ? 'error-text' : 'muted'}>
              {error ?? 'O acesso é feito apenas por link de convite.'}
            </p>
          </div>
        </div>
      )
    }
    return (
      <NameForm
        notice={error}
        onSubmit={async (name) => {
          const u = await api.createUser(name)
          userCode.set(u.code)
          setError(null)
          await refreshMe()
        }}
      />
    )
  }

  // Convidado sem nome definido pelo admin.
  if (!user.name) {
    return (
      <NameForm
        invited
        onSubmit={async (name) => {
          await api.setName(name)
          await refreshMe()
        }}
      />
    )
  }

  return (
    <EvaluationScreen
      user={user}
      progress={progress}
      onProgressChange={refreshMe}
      onLogout={logout}
    />
  )
}
