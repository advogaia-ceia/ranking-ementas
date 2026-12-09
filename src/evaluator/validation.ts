import type { Answer, Question } from '../api.ts'

export type Draft = Record<number, Answer>

export function isRequired(q: Question, draft: Draft) {
  if (q.required) return true
  if (!q.required_if_question_id || !q.required_if_values?.length) return false
  const dep = draft[q.required_if_question_id]
  const value = dep?.choice ?? (dep?.scale != null ? String(dep.scale) : null)
  return value != null && q.required_if_values.includes(value)
}

/** Retorna mapa questionId -> mensagem de erro. Vazio = válido. */
export function validate(questions: Question[], draft: Draft) {
  const errors: Record<number, string> = {}
  for (const q of questions) {
    const a = draft[q.id]
    if (!isRequired(q, draft)) continue
    if (q.kind === 'scale' && !a?.notPossible && a?.scale == null) {
      errors[q.id] = q.allow_not_possible
        ? 'Escolha uma nota ou marque "Não é possível dizer".'
        : 'Escolha uma nota.'
    }
    if (q.kind === 'choice' && !a?.choice) errors[q.id] = 'Escolha uma opção.'
    if (q.kind === 'text' && !a?.text?.trim()) errors[q.id] = 'Campo obrigatório.'
  }
  return errors
}
