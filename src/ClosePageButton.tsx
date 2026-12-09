import { LogOut } from 'lucide-react'
import { useState } from 'react'

/**
 * Fecha a aba. O navegador só permite window.close() em abas abertas por script
 * (ex.: link com target="_blank"). Se não fechar, volta ao site de origem;
 * sem origem conhecida, pede para o usuário fechar a aba.
 */
export default function ClosePageButton({ label = 'Sair' }: { label?: string }) {
  const [hint, setHint] = useState(false)

  const close = () => {
    window.close()
    window.setTimeout(() => {
      if (window.closed) return
      const ref = document.referrer
      if (ref && new URL(ref).origin !== window.location.origin) window.location.href = ref
      else setHint(true)
    }, 150)
  }

  return (
    <div className="close-page">
      <button type="button" className="logout-btn" onClick={close}>
        <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
        <span className="btn-label">{label}</span>
      </button>
      {hint && (
        <p className="muted small" role="status">
          Você já pode fechar esta aba.
        </p>
      )}
    </div>
  )
}
