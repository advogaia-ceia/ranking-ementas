import { useCallback, useEffect, useState } from 'react'
import { adminApi, type Question } from '../api.ts'
import { useAsyncAction } from './useAsyncAction.ts'

const KINDS = { scale: 'Escala (notas)', choice: 'Múltipla escolha', text: 'Texto livre' }

type Draft = Omit<Question, 'id'> & { id?: number }

const newQuestion = (position: number): Draft => ({
  text: '',
  help: '',
  kind: 'scale',
  options: { min: 1, max: 5, minLabel: '', maxLabel: '' },
  allow_not_possible: true,
  required: true,
  required_if_question_id: null,
  required_if_values: null,
  numbered: true,
  position,
  active: true,
})

export default function Questions() {
  const [list, setList] = useState<Question[]>([])
  const [editing, setEditing] = useState<Draft | null>(null)
  const { run, error } = useAsyncAction()

  const refresh = useCallback(() => run(async () => setList(await adminApi.get('/questions'))), [run])
  useEffect(() => {
    refresh()
  }, [refresh])

  const move = (q: Question, dir: -1 | 1) =>
    run(async () => {
      const i = list.findIndex((x) => x.id === q.id)
      if (!list[i + dir]) return
      const order = [...list]
      ;[order[i], order[i + dir]] = [order[i + dir], order[i]]
      // Renumera tudo em sequência; só envia o que mudou.
      for (const [pos, item] of order.entries()) {
        if (item.position !== pos) await adminApi.put(`/questions/${item.id}`, { position: pos })
      }
      await refresh()
    })

  let n = 0
  return (
    <section>
      <div className="section-head">
        <h2>Perguntas</h2>
        <button
          className="btn primary"
          onClick={() => setEditing(newQuestion((list.at(-1)?.position ?? -1) + 1))}
        >
          + Nova pergunta
        </button>
      </div>
      <p className="muted small">
        Perguntas com avaliações não podem ser excluídas; desative-as para escondê-las sem perder dados.
      </p>
      {error && <p className="error-text">{error}</p>}

      {editing && (
        <QuestionEditor
          draft={editing}
          all={list}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            refresh()
          }}
        />
      )}

      <table className="table">
        <thead>
          <tr>
            <th>Ordem</th>
            <th>Pergunta</th>
            <th>Tipo</th>
            <th>Regras</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {list.map((q, i) => (
            <tr key={q.id}>
              <td className="nowrap">
                <button className="btn icon" disabled={i === 0} onClick={() => move(q, -1)} aria-label="Subir">
                  ↑
                </button>
                <button className="btn icon" disabled={i === list.length - 1} onClick={() => move(q, 1)} aria-label="Descer">
                  ↓
                </button>
              </td>
              <td>
                {q.numbered && q.active ? <strong>{++n}. </strong> : null}
                {q.text}
              </td>
              <td>{KINDS[q.kind]}</td>
              <td className="small muted">
                {q.required ? 'Obrigatória' : q.required_if_question_id ? 'Condicional' : 'Opcional'}
                {q.allow_not_possible ? ' · "Não é possível dizer"' : ''}
              </td>
              <td>{q.active ? <span className="badge ok">Ativa</span> : <span className="badge">Inativa</span>}</td>
              <td className="nowrap">
                <button className="btn link small" onClick={() => setEditing(q)}>
                  Editar
                </button>
                <button
                  className="btn link danger small"
                  onClick={() =>
                    run(async () => {
                      if (!confirm('Excluir esta pergunta?')) return
                      await adminApi.del(`/questions/${q.id}`)
                      await refresh()
                    })
                  }
                >
                  Excluir
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function QuestionEditor({
  draft: initial,
  all,
  onCancel,
  onSaved,
}: {
  draft: Draft
  all: Question[]
  onCancel: () => void
  onSaved: () => void
}) {
  const [q, setQ] = useState<Draft>(initial)
  const [choiceText, setChoiceText] = useState(() =>
    initial.kind === 'choice'
      ? (initial.options as { value: string; label: string }[]).map((o) => `${o.value} | ${o.label}`).join('\n')
      : '',
  )
  const { run, error, busy } = useAsyncAction()
  const set = (patch: Partial<Draft>) => setQ((x) => ({ ...x, ...patch }))
  const setOpt = (patch: Record<string, unknown>) => set({ options: { ...q.options, ...patch } })

  const changeKind = (kind: Draft['kind']) => {
    if (kind === 'scale') set({ kind, options: { min: 1, max: 5, minLabel: '', maxLabel: '' } })
    else if (kind === 'choice') set({ kind, options: [], allow_not_possible: false })
    else set({ kind, options: {}, allow_not_possible: false })
  }

  const save = () =>
    run(async () => {
      const body: Record<string, unknown> = { ...q }
      delete body.id
      delete (body as { created_at?: unknown }).created_at
      delete (body as { updated_at?: unknown }).updated_at
      if (q.kind === 'choice') {
        body.options = choiceText
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean)
          .map((l) => {
            const [value, ...rest] = l.split('|')
            const label = rest.join('|').trim() || value.trim()
            return { value: value.trim(), label }
          })
        if (!(body.options as unknown[]).length) throw new Error('Informe ao menos uma opção.')
      }
      if (!q.text.trim()) throw new Error('Informe o texto da pergunta.')
      if (q.id) await adminApi.put(`/questions/${q.id}`, body)
      else await adminApi.post('/questions', body)
      onSaved()
    })

  const dependOn = all.find((x) => x.id === q.required_if_question_id)

  return (
    <div className="card editor-card">
      <h3>{q.id ? 'Editar pergunta' : 'Nova pergunta'}</h3>
      <label className="field">
        <span>Texto</span>
        <input value={q.text} onChange={(e) => set({ text: e.target.value })} />
      </label>
      <label className="field">
        <span>Texto de ajuda (opcional)</span>
        <input value={q.help ?? ''} onChange={(e) => set({ help: e.target.value })} />
      </label>
      <div className="grid-3">
        <label className="field">
          <span>Tipo</span>
          <select value={q.kind} onChange={(e) => changeKind(e.target.value as Draft['kind'])}>
            {Object.entries(KINDS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Posição</span>
          <input type="number" value={q.position} onChange={(e) => set({ position: Number(e.target.value) })} />
        </label>
      </div>

      {q.kind === 'scale' && (
        <div className="grid-4">
          <label className="field">
            <span>Mínimo</span>
            <input type="number" value={q.options.min} onChange={(e) => setOpt({ min: Number(e.target.value) })} />
          </label>
          <label className="field">
            <span>Máximo</span>
            <input type="number" value={q.options.max} onChange={(e) => setOpt({ max: Number(e.target.value) })} />
          </label>
          <label className="field">
            <span>Rótulo do mínimo</span>
            <input value={q.options.minLabel ?? ''} onChange={(e) => setOpt({ minLabel: e.target.value })} />
          </label>
          <label className="field">
            <span>Rótulo do máximo</span>
            <input value={q.options.maxLabel ?? ''} onChange={(e) => setOpt({ maxLabel: e.target.value })} />
          </label>
        </div>
      )}

      {q.kind === 'choice' && (
        <label className="field">
          <span>Opções — uma por linha, no formato "valor | rótulo"</span>
          <textarea rows={6} value={choiceText} onChange={(e) => setChoiceText(e.target.value)} />
        </label>
      )}

      <div className="checks">
        <label className="check-field">
          <input type="checkbox" checked={q.required} onChange={(e) => set({ required: e.target.checked })} />
          Obrigatória
        </label>
        {q.kind === 'scale' && (
          <label className="check-field">
            <input
              type="checkbox"
              checked={q.allow_not_possible}
              onChange={(e) => set({ allow_not_possible: e.target.checked })}
            />
            Permitir "Não é possível dizer"
          </label>
        )}
        <label className="check-field">
          <input type="checkbox" checked={q.numbered} onChange={(e) => set({ numbered: e.target.checked })} />
          Numerada
        </label>
        <label className="check-field">
          <input type="checkbox" checked={q.active} onChange={(e) => set({ active: e.target.checked })} />
          Ativa
        </label>
      </div>

      {!q.required && (
        <div className="grid-2">
          <label className="field">
            <span>Obrigatória somente se a pergunta…</span>
            <select
              value={q.required_if_question_id ?? ''}
              onChange={(e) => set({ required_if_question_id: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">— nunca —</option>
              {all
                .filter((x) => x.id !== q.id && x.kind !== 'text')
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.text}
                  </option>
                ))}
            </select>
          </label>
          {q.required_if_question_id && (
            <label className="field">
              <span>…tiver um destes valores (separados por vírgula)</span>
              <input
                value={(q.required_if_values ?? []).join(', ')}
                placeholder={
                  dependOn?.kind === 'choice'
                    ? (dependOn.options as { value: string }[]).map((o) => o.value).join(', ')
                    : '1, 2'
                }
                onChange={(e) =>
                  set({
                    required_if_values: e.target.value
                      .split(',')
                      .map((v) => v.trim())
                      .filter(Boolean),
                  })
                }
              />
            </label>
          )}
        </div>
      )}

      {error && <p className="error-text">{error}</p>}
      <div className="row-end">
        <button className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button className="btn primary" onClick={save} disabled={busy}>
          Salvar
        </button>
      </div>
    </div>
  )
}
