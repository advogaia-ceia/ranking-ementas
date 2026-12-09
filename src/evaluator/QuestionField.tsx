import type { Answer, Question } from '../api.ts'

type Props = {
  question: Question
  number: number | null
  value: Answer | undefined
  required: boolean
  error?: string
  onChange: (a: Answer) => void
}

export default function QuestionField({ question: q, number, value, required, error, onChange }: Props) {
  const base: Answer = value ?? { questionId: q.id }
  const set = (patch: Partial<Answer>) => onChange({ ...base, ...patch, questionId: q.id })
  const name = `q-${q.id}`

  return (
    <fieldset className={`question${error ? ' has-error' : ''}`}>
      <legend>
        {number != null && <span className="qnum">{number}.</span>}
        {q.text}
        {required && <span className="req" aria-label="obrigatória"> *</span>}
      </legend>
      {q.help && <p className="help">{q.help}</p>}

      {q.kind === 'scale' && <Scale q={q} value={base} set={set} name={name} />}

      {q.kind === 'choice' && (
        <div className="choices">
          {(q.options as { value: string; label: string }[]).map((o) => (
            <label key={o.value} className={`choice sev-${o.value}`}>
              <input
                type="radio"
                name={name}
                checked={base.choice === o.value}
                onChange={() => set({ choice: o.value })}
              />
              <span>{o.label}</span>
            </label>
          ))}
        </div>
      )}

      {q.kind === 'text' && (
        <textarea
          rows={5}
          value={base.text ?? ''}
          onChange={(e) => set({ text: e.target.value })}
          placeholder="Descreva o problema e cole o trecho do inteiro teor que o evidencia."
        />
      )}

      {error && <p className="error-text small">{error}</p>}
    </fieldset>
  )
}

function Scale({
  q,
  value,
  set,
  name,
}: {
  q: Question
  value: Answer
  set: (p: Partial<Answer>) => void
  name: string
}) {
  const min = q.options?.min ?? 1
  const max = q.options?.max ?? 5
  const nums = Array.from({ length: max - min + 1 }, (_, i) => min + i)
  const disabled = !!value.notPossible

  return (
    <>
      <div className={`scale${disabled ? ' disabled' : ''}`} role="radiogroup">
        {nums.map((n) => (
          <label key={n} className={`scale-opt${value.scale === n ? ' selected' : ''}`}>
            <input
              type="radio"
              name={name}
              disabled={disabled}
              checked={value.scale === n}
              onChange={() => set({ scale: n })}
            />
            <span>{n}</span>
          </label>
        ))}
      </div>
      {(q.options?.minLabel || q.options?.maxLabel) && (
        <div className="scale-labels">
          <span>{q.options?.minLabel}</span>
          <span>{q.options?.maxLabel}</span>
        </div>
      )}
      {q.allow_not_possible && (
        <label className="not-possible">
          <input
            type="checkbox"
            checked={disabled}
            onChange={(e) =>
              set(e.target.checked ? { notPossible: true, scale: null } : { notPossible: false })
            }
          />
          Não é possível dizer
        </label>
      )}
    </>
  )
}
