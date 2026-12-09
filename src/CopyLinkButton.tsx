import { Check, Link2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { personalLink } from './api.ts'

/** Copia o link pessoal (/?c=<código>). Sem clipboard, mostra o link para copiar à mão. */
export default function CopyLinkButton({
  code,
  label = 'Copiar meu link',
  title = 'Copie e guarde este link para continuar em outro aparelho ou navegador.',
  compact = false,
}: {
  code: string
  label?: string
  title?: string
  compact?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const copy = async () => {
    const link = personalLink(code)
    try {
      await navigator.clipboard.writeText(link)
    } catch {
      window.prompt('Copie o link:', link)
      return
    }
    setCopied(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setCopied(false), 2000)
  }

  return (
    <button
      type="button"
      className={`copy-btn${copied ? ' is-copied' : ''}${compact ? ' compact' : ''}`}
      onClick={copy}
      title={title}
    >
      {/* Os dois estados ocupam a mesma célula: a largura não muda na troca. */}
      <span className="copy-state idle" aria-hidden={copied}>
        <Link2 size={15} strokeWidth={1.75} aria-hidden="true" />
        <span className="btn-label">{label}</span>
      </span>
      <span className="copy-state done" aria-hidden={!copied}>
        <Check size={15} strokeWidth={2.25} aria-hidden="true" />
        <span className="btn-label">Link copiado</span>
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? 'Link copiado para a área de transferência' : ''}
      </span>
    </button>
  )
}
