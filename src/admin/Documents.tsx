import { useCallback, useEffect, useMemo, useState } from 'react'
import { adminApi, type Question } from '../api.ts'
import { useAsyncAction } from './useAsyncAction.ts'

type DocRow = {
  id: number
  title: string
  process_number: string | null
  active: boolean
  ementas_count: number
  evaluators: number
}

type Ementa = {
  id: number
  content: string
  source: string | null
  active: boolean
  evaluations: number
  rank_count: number
  avg_rank: number | null
}

type DocFull = {
  id: number
  title: string
  process_number: string | null
  content: string
  active: boolean
  created_at: string
  ementas: Ementa[]
}

type AnswerRow = {
  evaluation_id: number
  ementa_id: number
  updated_at: string
  user_id: number
  user_name: string | null
  question_id: number
  scale_value: number | null
  choice_value: string | null
  text_value: string | null
  not_possible: boolean
}

type Selection = number | 'new' | null

// ============================================================
// Lista + detalhe
// ============================================================

export default function Documents() {
  const [rows, setRows] = useState<DocRow[]>([])
  const [selected, setSelected] = useState<Selection>(null)
  const [search, setSearch] = useState('')
  const { run, error, busy } = useAsyncAction()

  const refresh = useCallback(() => run(async () => setRows(await adminApi.get('/documents'))), [run])
  useEffect(() => {
    refresh()
  }, [refresh])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return rows
    return rows.filter((r) => `${r.title} ${r.process_number ?? ''} ${r.id}`.toLowerCase().includes(q))
  }, [rows, search])

  return (
    <div className="master-detail">
      <aside className="md-list">
        <div className="md-list-head">
          <h2>Inteiros teores</h2>
          <button className="btn primary small" onClick={() => setSelected('new')}>
            + Novo
          </button>
        </div>
        <input
          className="md-search"
          placeholder="Buscar por título ou processo…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {error && <p className="error-text small">{error}</p>}
        <ul className="doc-list">
          {filtered.map((r) => (
            <li key={r.id}>
              <button
                className={`doc-item${selected === r.id ? ' selected' : ''}`}
                onClick={() => setSelected(r.id)}
              >
                <span className="doc-item-title">{r.title}</span>
                <span className="doc-item-meta">
                  #{r.id}
                  {r.process_number ? ` · ${r.process_number}` : ''}
                </span>
                <span className="doc-item-meta">
                  {r.ementas_count} ementa{r.ementas_count === 1 ? '' : 's'} · {r.evaluators} avaliador
                  {r.evaluators === 1 ? '' : 'es'}
                  {!r.active && <span className="badge">Inativo</span>}
                </span>
              </button>
            </li>
          ))}
          {!filtered.length && !busy && (
            <li className="muted small empty">
              {rows.length ? 'Nada encontrado.' : 'Nenhum inteiro teor cadastrado ainda.'}
            </li>
          )}
        </ul>
      </aside>

      <section className="md-detail">
        {selected === null && (
          <div className="md-empty muted">Selecione um inteiro teor na lista ou crie um novo.</div>
        )}
        {selected === 'new' && (
          <NewDocument
            onCancel={() => setSelected(null)}
            onCreated={(id) => {
              refresh()
              setSelected(id)
            }}
          />
        )}
        {typeof selected === 'number' && (
          <DocumentDetail
            key={selected}
            id={selected}
            onChanged={refresh}
            onDeleted={() => {
              setSelected(null)
              refresh()
            }}
          />
        )}
      </section>
    </div>
  )
}

// ============================================================
// Criar inteiro teor
// ============================================================

type EmentaDraft = { key: number; content: string; source: string }
let draftKey = 0
const blankEmenta = (): EmentaDraft => ({ key: ++draftKey, content: '', source: '' })

function NewDocument({ onCancel, onCreated }: { onCancel: () => void; onCreated: (id: number) => void }) {
  const [title, setTitle] = useState('')
  const [processNumber, setProcessNumber] = useState('')
  const [content, setContent] = useState('')
  const [ementas, setEmentas] = useState<EmentaDraft[]>(() => [blankEmenta()])
  const { run, error, busy } = useAsyncAction()

  const setEmenta = (key: number, patch: Partial<EmentaDraft>) =>
    setEmentas((list) => list.map((e) => (e.key === key ? { ...e, ...patch } : e)))

  const save = () =>
    run(async () => {
      if (!title.trim() || !content.trim()) throw new Error('Preencha título e inteiro teor.')
      const created = await adminApi.post<{ id: number }>('/documents', {
        title: title.trim(),
        process_number: processNumber.trim() || null,
        content,
        ementas: ementas.filter((e) => e.content.trim()),
      })
      onCreated(created.id)
    })

  return (
    <div className="detail">
      <div className="detail-head">
        <h2>Novo inteiro teor</h2>
        <div className="spacer" />
        <button className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button className="btn primary" onClick={save} disabled={busy}>
          {busy ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}

      <div className="grid-2">
        <label className="field">
          <span>Título</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
        </label>
        <label className="field">
          <span>Número do processo</span>
          <input value={processNumber} onChange={(e) => setProcessNumber(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Inteiro teor</span>
        <textarea rows={12} value={content} onChange={(e) => setContent(e.target.value)} />
      </label>

      <h3 className="block-title">Ementas ({ementas.length})</h3>
      {ementas.map((e, i) => (
        <div key={e.key} className="card ementa-card">
          <div className="ementa-card-head">
            <strong>Ementa {i + 1}</strong>
            <div className="spacer" />
            <button
              className="btn icon"
              title="Remover ementa"
              aria-label="Remover ementa"
              onClick={() => setEmentas((list) => list.filter((x) => x.key !== e.key))}
            >
              −
            </button>
          </div>
          <textarea
            rows={5}
            value={e.content}
            onChange={(ev) => setEmenta(e.key, { content: ev.target.value })}
            placeholder="Texto da ementa"
          />
          <label className="field inline">
            <span>Origem (modelo/versão — oculto para o avaliador)</span>
            <input value={e.source} onChange={(ev) => setEmenta(e.key, { source: ev.target.value })} />
          </label>
        </div>
      ))}
      <button className="btn add-btn" onClick={() => setEmentas((list) => [...list, blankEmenta()])}>
        + Adicionar ementa
      </button>
    </div>
  )
}

// ============================================================
// Detalhe de um inteiro teor
// ============================================================

function DocumentDetail({
  id,
  onChanged,
  onDeleted,
}: {
  id: number
  onChanged: () => void
  onDeleted: () => void
}) {
  const [doc, setDoc] = useState<DocFull | null>(null)
  const [answers, setAnswers] = useState<AnswerRow[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const { run, error, busy } = useAsyncAction()

  const load = useCallback(
    () =>
      run(async () => {
        const [d, a, q] = await Promise.all([
          adminApi.get<DocFull>(`/documents/${id}`),
          adminApi.get<AnswerRow[]>(`/documents/${id}/answers`),
          adminApi.get<Question[]>('/questions'),
        ])
        setDoc(d)
        setAnswers(a)
        setQuestions(q)
      }),
    [id, run],
  )
  useEffect(() => {
    load()
  }, [load])

  const reloadAll = async () => {
    await load()
    onChanged()
  }

  if (!doc) return <div className="md-empty muted">{error ?? 'Carregando…'}</div>

  const toggleActive = () =>
    run(async () => {
      await adminApi.put(`/documents/${id}`, { active: !doc.active })
      await reloadAll()
    })

  const remove = () =>
    run(async () => {
      const msg = doc.ementas.length
        ? 'Excluir este inteiro teor? Remova as ementas antes (ou desative o documento).'
        : 'Excluir este inteiro teor?'
      if (!confirm(msg)) return
      await adminApi.del(`/documents/${id}`)
      onDeleted()
    })

  const long = doc.content.length > 1500

  return (
    <div className="detail">
      {editing ? (
        <DocumentForm
          doc={doc}
          onCancel={() => setEditing(false)}
          onSaved={async () => {
            setEditing(false)
            await reloadAll()
          }}
        />
      ) : (
        <>
          <div className="detail-head">
            <div>
              <span className="eyebrow">
                Inteiro teor #{doc.id}
                {doc.process_number ? ` · Processo ${doc.process_number}` : ''}
              </span>
              <h2>{doc.title}</h2>
            </div>
            <div className="spacer" />
            {doc.active ? <span className="badge ok">Ativo</span> : <span className="badge">Inativo</span>}
          </div>
          <div className="detail-actions">
            <button className="btn" onClick={() => setEditing(true)}>
              Editar
            </button>
            <button className="btn" onClick={toggleActive} disabled={busy}>
              {doc.active ? 'Desativar' : 'Ativar'}
            </button>
            <button className="btn danger" onClick={remove} disabled={busy}>
              Excluir
            </button>
          </div>
          {error && <p className="error-text">{error}</p>}

          <div className={`doc-preview${long && !expanded ? ' clamped' : ''}`}>{doc.content}</div>
          {long && (
            <button className="btn link small" onClick={() => setExpanded((x) => !x)}>
              {expanded ? 'Mostrar menos' : 'Mostrar inteiro teor completo'}
            </button>
          )}
        </>
      )}

      <div className="block-head">
        <h3 className="block-title">Ementas ({doc.ementas.length})</h3>
        <span className="muted small">{new Set(answers.map((a) => a.user_id)).size} avaliador(es)</span>
      </div>

      {doc.ementas.map((e, i) => (
        <EmentaCard
          key={e.id}
          index={i}
          ementa={e}
          questions={questions}
          answers={answers.filter((a) => a.ementa_id === e.id)}
          onChanged={reloadAll}
        />
      ))}
      {!doc.ementas.length && !adding && <p className="muted small">Nenhuma ementa cadastrada.</p>}

      {adding ? (
        <EmentaEditor
          title="Nova ementa"
          initial={{ content: '', source: '' }}
          onCancel={() => setAdding(false)}
          onSave={async (data) => {
            await adminApi.post('/ementas', { document_id: id, ...data })
            setAdding(false)
            await reloadAll()
          }}
        />
      ) : (
        <button className="btn add-btn" onClick={() => setAdding(true)}>
          + Adicionar ementa
        </button>
      )}
    </div>
  )
}

function DocumentForm({
  doc,
  onCancel,
  onSaved,
}: {
  doc: DocFull
  onCancel: () => void
  onSaved: () => void
}) {
  const [title, setTitle] = useState(doc.title)
  const [processNumber, setProcessNumber] = useState(doc.process_number ?? '')
  const [content, setContent] = useState(doc.content)
  const { run, error, busy } = useAsyncAction()

  const save = () =>
    run(async () => {
      if (!title.trim() || !content.trim()) throw new Error('Preencha título e inteiro teor.')
      await adminApi.put(`/documents/${doc.id}`, {
        title: title.trim(),
        process_number: processNumber.trim() || null,
        content,
      })
      onSaved()
    })

  return (
    <div className="card editor-card">
      <div className="detail-head">
        <h3>Editar inteiro teor #{doc.id}</h3>
        <div className="spacer" />
        <button className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button className="btn primary" onClick={save} disabled={busy}>
          {busy ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
      {error && <p className="error-text">{error}</p>}
      <div className="grid-2">
        <label className="field">
          <span>Título</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="field">
          <span>Número do processo</span>
          <input value={processNumber} onChange={(e) => setProcessNumber(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span>Inteiro teor</span>
        <textarea rows={16} value={content} onChange={(e) => setContent(e.target.value)} />
      </label>
    </div>
  )
}

// ============================================================
// Ementa: visualização, edição e avaliações recebidas
// ============================================================

function EmentaEditor({
  title,
  initial,
  onCancel,
  onSave,
}: {
  title: string
  initial: { content: string; source: string }
  onCancel: () => void
  onSave: (data: { content: string; source: string | null }) => Promise<void>
}) {
  const [content, setContent] = useState(initial.content)
  const [source, setSource] = useState(initial.source)
  const { run, error, busy } = useAsyncAction()

  return (
    <div className="card ementa-card editing">
      <div className="ementa-card-head">
        <strong>{title}</strong>
      </div>
      <textarea rows={6} value={content} onChange={(e) => setContent(e.target.value)} autoFocus />
      <label className="field inline">
        <span>Origem (modelo/versão — oculto para o avaliador)</span>
        <input value={source} onChange={(e) => setSource(e.target.value)} />
      </label>
      {error && <p className="error-text small">{error}</p>}
      <div className="row-end">
        <button className="btn" onClick={onCancel}>
          Cancelar
        </button>
        <button
          className="btn primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (!content.trim()) throw new Error('A ementa não pode ficar vazia.')
              await onSave({ content, source: source.trim() || null })
            })
          }
        >
          Salvar ementa
        </button>
      </div>
    </div>
  )
}

function EmentaCard({
  index,
  ementa: e,
  questions,
  answers,
  onChanged,
}: {
  index: number
  ementa: Ementa
  questions: Question[]
  answers: AnswerRow[]
  onChanged: () => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [showEvals, setShowEvals] = useState(false)
  const { run, error, busy } = useAsyncAction()

  if (editing) {
    return (
      <EmentaEditor
        title={`Editar ementa ${index + 1}`}
        initial={{ content: e.content, source: e.source ?? '' }}
        onCancel={() => setEditing(false)}
        onSave={async (data) => {
          await adminApi.put(`/ementas/${e.id}`, data)
          setEditing(false)
          await onChanged()
        }}
      />
    )
  }

  const scaleQs = questions.filter((q) => q.kind === 'scale')
  const averages = scaleQs.map((q) => {
    const vals = answers.filter((a) => a.question_id === q.id && a.scale_value != null).map((a) => a.scale_value!)
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null
  })

  return (
    <div className={`card ementa-card${e.active ? '' : ' inactive'}`}>
      <div className="ementa-card-head">
        <strong>Ementa {index + 1}</strong>
        <span className="muted small">#{e.id}</span>
        {e.source && <span className="badge">{e.source}</span>}
        {!e.active && <span className="badge">Inativa</span>}
        <div className="spacer" />
        <button className="btn link small" onClick={() => setEditing(true)}>
          Editar
        </button>
        <button
          className="btn link small"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await adminApi.put(`/ementas/${e.id}`, { active: !e.active })
              await onChanged()
            })
          }
        >
          {e.active ? 'Desativar' : 'Ativar'}
        </button>
        <button
          className="btn icon danger"
          title="Remover ementa"
          aria-label="Remover ementa"
          disabled={busy}
          onClick={() =>
            run(async () => {
              if (e.evaluations > 0) {
                throw new Error('Esta ementa já tem avaliações. Desative-a em vez de excluir.')
              }
              if (!confirm(`Excluir a ementa ${index + 1}?`)) return
              await adminApi.del(`/ementas/${e.id}`)
              await onChanged()
            })
          }
        >
          −
        </button>
      </div>

      <p className="ementa-body">{e.content}</p>
      {error && <p className="error-text small">{error}</p>}

      <div className="ementa-stats">
        <span className="small muted">
          {e.evaluations} avaliação{e.evaluations === 1 ? '' : 'ões'}
        </span>
        {e.avg_rank != null && (
          <span className="stat-pill rank" title={`Posição média em ${e.rank_count} ranking(s); 1 = melhor`}>
            Posição média <strong>{e.avg_rank.toFixed(1)}º</strong>
          </span>
        )}
        {e.evaluations > 0 &&
          scaleQs.map((q, i) => (
            <span key={q.id} className="stat-pill" title={q.text}>
              Q{i + 1} <strong>{averages[i] != null ? averages[i]!.toFixed(1) : '—'}</strong>
            </span>
          ))}
        {e.evaluations > 0 && (
          <button className="btn link small" onClick={() => setShowEvals((x) => !x)}>
            {showEvals ? 'Ocultar avaliações' : 'Ver avaliações'}
          </button>
        )}
      </div>

      {showEvals && <EvaluationsTable questions={questions} answers={answers} />}
    </div>
  )
}

function EvaluationsTable({ questions, answers }: { questions: Question[]; answers: AnswerRow[] }) {
  const evaluations = useMemo(() => {
    const map = new Map<number, { user: string; date: string; byQ: Map<number, AnswerRow> }>()
    for (const a of answers) {
      if (!map.has(a.evaluation_id)) {
        map.set(a.evaluation_id, {
          user: a.user_name ?? `Avaliador #${a.user_id}`,
          date: a.updated_at,
          byQ: new Map(),
        })
      }
      map.get(a.evaluation_id)!.byQ.set(a.question_id, a)
    }
    return [...map.values()]
  }, [answers])

  let n = 0
  const labels = new Map(questions.map((q) => [q.id, q.numbered ? `Q${++n}` : q.text]))

  const render = (q: Question, a?: AnswerRow) => {
    if (!a) return '—'
    if (a.not_possible) return <span className="muted">Não é possível dizer</span>
    if (q.kind === 'scale') return a.scale_value ?? '—'
    if (q.kind === 'choice') {
      const opt = (q.options as { value: string; label: string }[]).find((o) => o.value === a.choice_value)
      return opt?.label ?? a.choice_value ?? '—'
    }
    return a.text_value ? <span className="pre">{a.text_value}</span> : '—'
  }

  return (
    <div className="evals">
      {evaluations.map((ev, i) => (
        <div key={i} className="eval-item">
          <div className="eval-item-head">
            <strong>{ev.user}</strong>
            <span className="muted small">{new Date(ev.date).toLocaleString('pt-BR')}</span>
          </div>
          <dl className="eval-answers">
            {questions.map((q) => (
              <div key={q.id} className={q.kind === 'scale' ? '' : 'wide'}>
                <dt title={q.text}>{labels.get(q.id)}</dt>
                <dd>{render(q, ev.byQ.get(q.id))}</dd>
              </div>
            ))}
          </dl>
        </div>
      ))}
    </div>
  )
}
