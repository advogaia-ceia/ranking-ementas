import { LogOut } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

/**
 * Botão "Sair". Com `confirm`, abre um popover de confirmação ancorado ao botão
 * (fecha com Esc, clique fora ou "Cancelar"). Sem `confirm`, sai direto.
 */
export default function LogoutButton({
  onLogout,
  confirm,
}: {
  onLogout: () => void
  confirm?: { title: string; body: ReactNode }
}) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)
  const popId = useId()

  useEffect(() => {
    if (!open) return
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown)
    }
  }, [open])

  return (
    <div className="logout-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`logout-btn${open ? ' is-open' : ''}`}
        onClick={() => (confirm ? setOpen((x) => !x) : onLogout())}
        aria-haspopup={confirm ? 'dialog' : undefined}
        aria-expanded={confirm ? open : undefined}
        aria-controls={confirm ? popId : undefined}
      >
        <LogOut size={15} strokeWidth={1.75} aria-hidden="true" />
        <span className="btn-label">Sair</span>
      </button>

      {confirm && open && (
        <div className="logout-pop" id={popId} role="dialog" aria-labelledby={`${popId}-t`}>
          <strong id={`${popId}-t`}>{confirm.title}</strong>
          <div className="logout-pop-body">{confirm.body}</div>
          <div className="logout-pop-actions">
            <button type="button" className="btn small" ref={cancelRef} onClick={() => setOpen(false)}>
              Cancelar
            </button>
            <button type="button" className="btn small danger-solid" onClick={onLogout}>
              <LogOut size={14} strokeWidth={2} aria-hidden="true" />
              Sair
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
