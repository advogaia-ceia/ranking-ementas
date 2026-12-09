export type Theme = 'light' | 'dark'
export const THEME_KEY = 'ementas.theme'

const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)')

/** Escolha salva pelo usuário, ou null para seguir o sistema. */
export function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return v === 'light' || v === 'dark' ? v : null
  } catch {
    return null
  }
}

export const systemTheme = (): Theme => (darkQuery().matches ? 'dark' : 'light')

export const effectiveTheme = (): Theme => storedTheme() ?? systemTheme()

/** Sem escolha salva, remove o atributo e o CSS segue prefers-color-scheme. */
export function applyTheme(choice: Theme | null) {
  const root = document.documentElement
  if (choice) root.dataset.theme = choice
  else delete root.dataset.theme
}

export function saveTheme(choice: Theme) {
  try {
    localStorage.setItem(THEME_KEY, choice)
  } catch {
    /* sem storage: vale só nesta sessão */
  }
  applyTheme(choice)
}

/** Avisa quando o tema do sistema muda. Retorna função para cancelar. */
export function onSystemThemeChange(fn: () => void) {
  const q = darkQuery()
  q.addEventListener('change', fn)
  return () => q.removeEventListener('change', fn)
}

export function initTheme() {
  applyTheme(storedTheme())
}
