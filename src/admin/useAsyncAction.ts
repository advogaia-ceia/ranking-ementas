import { useCallback, useState } from 'react'

/** Executa ação assíncrona controlando busy e mensagem (erro ou sucesso). */
export function useAsyncAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = useCallback(async (fn: () => Promise<unknown>, successMessage?: string) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      if (successMessage) setError(successMessage)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }, [])

  return { run, busy, error }
}
