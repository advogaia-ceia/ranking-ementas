import { useState, type FormEvent } from 'react'
import { Scale } from 'lucide-react'

export default function NameForm({
  invited = false,
  notice,
  onSubmit,
}: {
  invited?: boolean
  notice?: string | null
  onSubmit: (name: string) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await onSubmit(name.trim())
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <span className="login-mark" aria-hidden="true">
          <Scale size={26} strokeWidth={1.6} />
        </span>
        <div>
          <span className="eyebrow">Análise de qualidade jurídica</span>
          <h1>Avaliação de Ementas</h1>
        </div>
        {notice && <p className="error-text">{notice}</p>}
        <p className="muted">
          {invited ? 'Você foi convidado(a) para avaliar ementas. ' : ''}
          Leia o inteiro teor de cada julgado e avalie as ementas geradas a partir dele.
          Seu progresso fica salvo neste navegador.
        </p>
        <label className="field">
          <span>Como devemos chamar você?</span>
          <input
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            autoFocus
          />
        </label>
        {error && <p className="error-text">{error}</p>}
        <button className="btn primary" disabled={busy || !name.trim()}>
          {busy ? 'Entrando…' : 'Começar'}
        </button>
      </form>
    </div>
  )
}
