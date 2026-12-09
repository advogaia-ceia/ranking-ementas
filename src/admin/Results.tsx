import { useEffect, useMemo, useState } from 'react'
import { adminApi, type Question } from '../api.ts'
import { useAsyncAction } from './useAsyncAction.ts'

type Row = {
  document_id: number
  title: string
  process_number: string | null
  ementa_id: number
  source: string | null
  question_id: number
  kind: 'scale' | 'choice'
  n: number
  avg: number | null
  not_possible: number
}
type ChoiceRow = { ementa_id: number; question_id: number; choice_value: string; n: number }
type RankRow = { ementa_id: number; n: number; avg_rank: number; first_place: number }
type TextRow = {
  ementa_id: number
  question_id: number
  text_value: string
  answered_at: string
  user_name: string | null
}
type ResultsData = { rows: Row[]; choices: ChoiceRow[]; ranks: RankRow[]; texts: TextRow[] }
type ChoiceOption = { value: string; label?: string }

type EmentaResult = {
  id: number
  ordinal: number
  source: string | null
  cells: Map<number, Row>
  rank?: RankRow
}

type DocGroup = {
  id: number
  title: string
  processNumber: string | null
  ementas: EmentaResult[]
}

const shortText = (text: string, max = 46) => (text.length > max ? `${text.slice(0, max)}…` : text)
const fmt = (value: number, digits = 1) => value.toFixed(digits).replace('.', ',')

function scaleBounds(q: Question) {
  const raw = q.options as { min?: number; max?: number } | null
  const min = Number(raw?.min ?? 1)
  const max = Number(raw?.max ?? 5)
  return { min, max: max > min ? max : min + 1 }
}

function choiceOptions(q: Question): ChoiceOption[] {
  return Array.isArray(q.options) ? (q.options as ChoiceOption[]) : []
}

export default function Results() {
  const [data, setData] = useState<ResultsData | null>(null)
  const [questions, setQuestions] = useState<Question[]>([])
  const { run, error, busy } = useAsyncAction()

  useEffect(() => {
    run(async () => {
      const [r, q] = await Promise.all([
        adminApi.get<ResultsData>('/results'),
        adminApi.get<Question[]>('/questions'),
      ])
      setData(r)
      setQuestions(q)
    })
  }, [run])

  const scaleQs = useMemo(() => {
    const withData = new Set((data?.rows ?? []).map((r) => r.question_id))
    return questions.filter((q) => q.kind === 'scale' && withData.has(q.id))
  }, [data, questions])

  const choiceQs = useMemo(() => {
    const withData = new Set((data?.choices ?? []).map((c) => c.question_id))
    return questions.filter((q) => q.kind === 'choice' && withData.has(q.id))
  }, [data, questions])

  const textQs = useMemo(() => {
    const withData = new Set((data?.texts ?? []).map((t) => t.question_id))
    return questions.filter((q) => q.kind === 'text' && withData.has(q.id))
  }, [data, questions])

  const groups = useMemo(() => {
    const docs = new Map<number, DocGroup>()
    const byEmenta = new Map<number, EmentaResult>()

    for (const r of data?.rows ?? []) {
      let doc = docs.get(r.document_id)
      if (!doc) {
        doc = { id: r.document_id, title: r.title, processNumber: r.process_number, ementas: [] }
        docs.set(r.document_id, doc)
      }
      let ementa = byEmenta.get(r.ementa_id)
      if (!ementa) {
        ementa = { id: r.ementa_id, ordinal: 0, source: r.source, cells: new Map() }
        byEmenta.set(r.ementa_id, ementa)
        doc.ementas.push(ementa)
      }
      ementa.cells.set(r.question_id, r)
    }

    const rankByEmenta = new Map((data?.ranks ?? []).map((r) => [r.ementa_id, r]))
    for (const ementa of byEmenta.values()) ementa.rank = rankByEmenta.get(ementa.id)

    const docList = [...docs.values()]
    for (const doc of docList) {
      doc.ementas.sort((a, b) => a.id - b.id)
      doc.ementas.forEach((ementa, index) => {
        ementa.ordinal = index + 1
      })
      doc.ementas.sort((a, b) => {
        const rankA = a.rank?.avg_rank ?? Infinity
        const rankB = b.rank?.avg_rank ?? Infinity
        if (rankA !== rankB) return rankA - rankB
        const firstA = a.rank?.first_place ?? 0
        const firstB = b.rank?.first_place ?? 0
        if (firstA !== firstB) return firstB - firstA
        return a.id - b.id
      })
    }
    return docList.sort((a, b) => a.id - b.id)
  }, [data])

  const choiceByCell = useMemo(() => {
    const map = new Map<string, ChoiceRow[]>()
    for (const c of data?.choices ?? []) {
      const key = `${c.ementa_id}:${c.question_id}`
      const list = map.get(key) ?? []
      list.push(c)
      map.set(key, list)
    }
    return map
  }, [data])

  const textByCell = useMemo(() => {
    const map = new Map<string, TextRow[]>()
    for (const t of data?.texts ?? []) {
      const key = `${t.ementa_id}:${t.question_id}`
      const list = map.get(key) ?? []
      list.push(t)
      map.set(key, list)
    }
    return map
  }, [data])

  const hasCriteria = scaleQs.length > 0
  const totalEmentas = groups.reduce((sum, doc) => sum + doc.ementas.length, 0)
  const totalRankings = (data?.ranks ?? []).reduce((sum, r) => sum + r.n, 0)

  return (
    <section>
      <div className="section-head">
        <h2>Resultados</h2>
        <div className="spacer" />
        <button
          className="btn primary"
          disabled={busy}
          onClick={() => run(() => adminApi.download('/export.xlsx', 'resultados.xlsx'))}
        >
          Exportar Excel
        </button>
        <button className="btn" disabled={busy} onClick={() => run(() => adminApi.download('/export-rankings.csv', 'rankings.csv'))}>
          Exportar rankings (CSV)
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={() => run(() => adminApi.download('/export.csv', 'avaliacoes.csv'))}
        >
          Exportar avaliações (CSV)
        </button>
      </div>
      <p className="muted small">
        Ranking: barra maior = melhor posição média (1º = melhor). Opções: distribuição das respostas por ementa,
        com a mais escolhida em destaque. Critérios: média das notas de escala (clique para ver cada pergunta).
        Texto: justificativas enviadas.
      </p>
      <div className="results-summary">
        <span className="stat-pill">
          {groups.length} documento{groups.length === 1 ? '' : 's'}
        </span>
        <span className="stat-pill">
          {totalEmentas} ementa{totalEmentas === 1 ? '' : 's'}
        </span>
        <span className="stat-pill rank">
          {totalRankings} ranking{totalRankings === 1 ? '' : 's'}
        </span>
      </div>
      {error && <p className="error-text">{error}</p>}
      {groups.map((doc) => (
        <section className="result-doc" key={doc.id}>
          <div className="result-doc-head">
            <div>
              <span className="eyebrow">Documento #{doc.id}</span>
              <h3>{doc.title}</h3>
              {doc.processNumber && <span className="muted small">Processo {doc.processNumber}</span>}
            </div>
            <div className="spacer" />
            <span className="badge">
              {doc.ementas.length} ementa{doc.ementas.length === 1 ? '' : 's'}
            </span>
          </div>

          <RankChart doc={doc} />

          <div className="table-wrap">
            <table className="table results-table">
              <thead>
                <tr>
                  <th>Ementa</th>
                  {hasCriteria && <th>Critérios</th>}
                  {choiceQs.map((q) => (
                    <th key={q.id} title={q.text}>
                      {shortText(q.text)}
                    </th>
                  ))}
                  {textQs.map((q) => (
                    <th key={q.id} title={q.text}>
                      {shortText(q.text)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {doc.ementas.map((ementa) => (
                  <tr key={ementa.id}>
                    <td className="result-ementa">
                      <strong>Ementa {ementa.ordinal}</strong>
                      <span className="muted small">#{ementa.id}</span>
                      {ementa.source && <span className="badge">{ementa.source}</span>}
                    </td>
                    {hasCriteria && (
                      <td>
                        <CriteriaResult ementa={ementa} scaleQs={scaleQs} />
                      </td>
                    )}
                    {choiceQs.map((q) => (
                      <td key={q.id}>
                        <ChoiceResult question={q} rows={choiceByCell.get(`${ementa.id}:${q.id}`)} />
                      </td>
                    ))}
                    {textQs.map((q) => (
                      <td key={q.id}>
                        <TextResult rows={textByCell.get(`${ementa.id}:${q.id}`)} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {!groups.length && <p className="muted">Nenhuma avaliação ainda.</p>}
    </section>
  )
}

function RankChart({ doc }: { doc: DocGroup }) {
  const ranked = doc.ementas.filter((e) => e.rank)
  if (!ranked.length) return null

  const sorted = [...ranked].sort((a, b) => {
    const rankA = a.rank!.avg_rank
    const rankB = b.rank!.avg_rank
    if (rankA !== rankB) return rankA - rankB
    if (a.rank!.first_place !== b.rank!.first_place) return b.rank!.first_place - a.rank!.first_place
    return a.id - b.id
  })
  const count = doc.ementas.length

  return (
    <div className="result-rank-chart">
      <div className="result-rank-head">
        <h4>Ranking das ementas</h4>
        <span className="muted small">barra maior = melhor posição média · menor é melhor</span>
      </div>
      {sorted.map((ementa, index) => {
        const rank = ementa.rank!
        const score = count <= 1 ? 1 : Math.max(0, Math.min(1, (count - rank.avg_rank) / (count - 1)))
        return (
          <div className={`result-rank-row${index === 0 ? ' top' : ''}`} key={ementa.id}>
            <span className="result-rank-pos">{index + 1}º</span>
            <span className="result-rank-name">
              Ementa {ementa.ordinal} <span className="muted small">#{ementa.id}</span>
            </span>
            <div className="result-rank-track">
              <span className="result-rank-fill" style={{ width: `${score * 100}%` }} />
            </div>
            <span className="result-rank-value">{fmt(rank.avg_rank)}º</span>
            <span className="muted small nowrap">
              n={rank.n} · {rank.first_place}× 1º
            </span>
          </div>
        )
      })}
    </div>
  )
}

function CriteriaResult({ ementa, scaleQs }: { ementa: EmentaResult; scaleQs: Question[] }) {
  const rows = scaleQs.map((q) => {
    const cell = ementa.cells.get(q.id)
    const answered = cell ? cell.n - cell.not_possible : 0
    return { q, cell, answered, bounds: scaleBounds(q) }
  })
  if (!rows.some((row) => row.cell?.avg != null)) return <span className="muted">—</span>

  let weighted = 0
  let total = 0
  for (const row of rows) {
    if (row.cell?.avg != null && row.answered > 0) {
      weighted += ((row.cell.avg - row.bounds.min) / (row.bounds.max - row.bounds.min)) * row.answered
      total += row.answered
    }
  }
  const overall = total ? weighted / total : null
  const maxes = new Set(rows.map((row) => row.bounds.max))
  const mins = new Set(rows.map((row) => row.bounds.min))
  const commonMax = maxes.size === 1 ? rows[0].bounds.max : null
  const commonMin = mins.size === 1 ? rows[0].bounds.min : null

  return (
    <details className="result-criteria">
      <summary>
        <span className="result-criteria-score">
          {overall == null
            ? '—'
            : commonMax != null && commonMin != null
              ? `${fmt(commonMin + overall * (commonMax - commonMin))} / ${commonMax}`
              : `${Math.round(overall * 100)}%`}
        </span>
        <span className="muted small">média dos critérios</span>
      </summary>
      <ul className="result-criteria-list">
        {rows.map(({ q, cell, answered, bounds }) => {
          const pct =
            cell?.avg == null
              ? 0
              : Math.max(0, Math.min(100, ((cell.avg - bounds.min) / (bounds.max - bounds.min)) * 100))
          return (
            <li key={q.id}>
              <div className="result-criteria-label">
                <span>{q.text}</span>
                <strong>{cell?.avg == null ? '—' : `${fmt(cell.avg)} / ${bounds.max}`}</strong>
              </div>
              <div className="result-criteria-track" title={q.text}>
                <span style={{ width: `${pct}%` }} />
              </div>
              <span className="muted small">
                n={answered}
                {cell && cell.not_possible > 0 ? ` · NP=${cell.not_possible}` : ''}
              </span>
            </li>
          )
        })}
      </ul>
    </details>
  )
}

function ChoiceResult({ question, rows }: { question: Question; rows?: ChoiceRow[] }) {
  if (!rows?.length) return <span className="muted">—</span>

  const counts = new Map(rows.map((r) => [r.choice_value, r.n]))
  const options = choiceOptions(question)
  const labelByValue = new Map(options.map((o) => [o.value, o.label ?? o.value]))
  const items = [...counts.entries()]
    .map(([value, n]) => ({ value, label: labelByValue.get(value) ?? value, n }))
    .sort((a, b) => {
      const indexA = options.findIndex((o) => o.value === a.value)
      const indexB = options.findIndex((o) => o.value === b.value)
      return (indexA < 0 ? Number.MAX_SAFE_INTEGER : indexA) - (indexB < 0 ? Number.MAX_SAFE_INTEGER : indexB)
    })
  const total = items.reduce((sum, item) => sum + item.n, 0)
  const top = Math.max(...items.map((item) => item.n))

  return (
    <div className="result-choice">
      <div className="result-choice-bar" role="img" aria-label="Distribuição das opções escolhidas">
        {items.map((item, index) => (
          <span
            key={item.value}
            className={`result-choice-seg c${index % 6}`}
            style={{ width: `${(item.n / total) * 100}%` }}
            title={`${item.label}: ${item.n} (${Math.round((item.n / total) * 100)}%)`}
          />
        ))}
      </div>
      <div className="result-choice-legend">
        {items.map((item, index) => {
          const pct = Math.round((item.n / total) * 100)
          return (
            <span
              key={item.value}
              className={`result-choice-item${item.n === top ? ' top' : ''}`}
              title={`${item.label}: ${item.n} (${pct}%)${item.n === top ? ' — mais escolhida' : ''}`}
            >
              <span className={`result-choice-dot c${index % 6}`} />
              <span className="result-choice-label">{item.label}</span>
              <strong>{item.n}</strong>
              <span className="muted">{pct}%</span>
            </span>
          )
        })}
      </div>
    </div>
  )
}

function TextResult({ rows }: { rows?: TextRow[] }) {
  if (!rows?.length) return <span className="muted">—</span>

  return (
    <details className="result-texts">
      <summary title={rows[0].text_value}>
        {rows.length} resposta{rows.length === 1 ? '' : 's'} · “{shortText(rows[0].text_value, 60)}”
      </summary>
      <ul className="result-text-list">
        {rows.map((row, index) => (
          <li key={`${row.ementa_id}:${row.question_id}:${index}`}>
            <p className="result-text-value">{row.text_value}</p>
            <span className="muted small">
              {row.user_name ?? 'Avaliador'} · {new Date(row.answered_at).toLocaleString('pt-BR')}
            </span>
          </li>
        ))}
      </ul>
    </details>
  )
}
