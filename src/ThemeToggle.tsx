import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { effectiveTheme, onSystemThemeChange, saveTheme, storedTheme, type Theme } from './theme.ts'

/** Alterna claro/escuro. Sem clique, segue o sistema operacional. */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(effectiveTheme)

  // Enquanto o usuário não escolher, acompanha mudanças do sistema.
  useEffect(
    () =>
      onSystemThemeChange(() => {
        if (!storedTheme()) setTheme(effectiveTheme())
      }),
    [],
  )

  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    const root = document.documentElement
    root.classList.add('theme-transition')
    saveTheme(next)
    setTheme(next)
    window.setTimeout(() => root.classList.remove('theme-transition'), 300)
  }

  const dark = theme === 'dark'
  const label = dark ? 'Usar tema claro' : 'Usar tema escuro'
  return (
    <button
      type="button"
      className={`theme-btn${dark ? ' is-dark' : ''}`}
      onClick={toggle}
      aria-label={label}
      title={label}
    >
      <Sun className="theme-icon sun" size={16} strokeWidth={1.75} aria-hidden="true" />
      <Moon className="theme-icon moon" size={16} strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}
