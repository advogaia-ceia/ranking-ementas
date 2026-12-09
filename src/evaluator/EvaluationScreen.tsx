import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type EvaluationPayload, type Progress, type User } from '../api.ts'
import CopyLinkButton from '../CopyLinkButton.tsx'
import ClosePageButton from '../ClosePageButton.tsx'
import LogoutButton from '../LogoutButton.tsx'
import ThemeToggle from '../ThemeToggle.tsx'
import UserBadge from '../UserBadge.tsx'
import ProgressMeter from '../ProgressMeter.tsx'
import { ArrowRight, Award, Scale } from 'lucide-react'
import QuestionField from './QuestionField.tsx'
import RankingStep from './RankingStep.tsx'
import { isRequired, validate, type Draft } from './validation.ts'

type Props = {
  user: User
  progress: Progress
  onProgressChange: () => Promise<void>
  onLogout: () => void
}

type History = Awaited<ReturnType<typeof api.history>>

function draftsFromPayload(p: EvaluationPayload) {
  const drafts: Record<number, Draft> = {}
  for (const e of p.ementas) drafts[e.id] = {}
  for (const a of p.answers) {
    drafts[a.ementa_id][a.question_id] = {
      questionId: a.question_id,
      scale: a.scale_value,
      choice: a.choice_value,
      text: a.text_value,
      notPossible: a.not_possible,
    }
  }
  return drafts
}

export default function EvaluationScreen({ user, progress, onProgressChange, onLogout }: Props) {
  const [data, setData] = useState<EvaluationPayload | null | undefined>(undefined)
  const [drafts, setDrafts] = useState<Record<number, Draft>>({})
  const [saved, setSaved] = useState<Set<number>>(new Set())
  const [dirty, setDirty] = useState<Set<number>>(new Set())
  const [active, setActive] = useState(0)
  const [errors, setErrors] = useState<Record<number, string>>({})
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [step, setStep] = useState<'evaluate' | 'rank'>('evaluate')
  const [rankOrder, setRankOrder] = useState<number[]>([])
  const [rankSaved, setRankSaved] = useState(false)

  const load = useCallback(async (documentId?: number) => {
    setData(undefined)
    const p = documentId ? await api.document(documentId) : await api.next()
    setData(p)
    setMessage(null)
    setErrors({})
    if (!p) return
    setDrafts(draftsFromPayload(p))
    const done = new Set(p.ementas.filter((e) => e.evaluation_id).map((e) => e.id))
    setSaved(done)
    setDirty(new Set())
    const firstPending = p.ementas.findIndex((e) => !done.has(e.id))
    setActive(firstPending === -1 ? 0 : firstPending)
    setRankOrder(p.ranking ?? p.ementas.map((e) => e.id))
    setRankSaved(!!p.ranking)
    // Tudo avaliado mas sem ranking: abre direto no ranking.
    setStep(firstPending === -1 && p.ementas.length > 1 && !p.ranking ? 'rank' : 'evaluate')
    window.scrollTo(0, 0)
  }, [])

  useEffect(() => {
    load().catch((err) => setMessage({ kind: 'error', text: err.message }))
  }, [load])

  // Aviso ao sair com respostas não salvas.
  useEffect(() => {
    if (!dirty.size) return
    const handler = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirty])

  const numbers = useMemo(() => {
    let n = 0
    return new Map(data?.questions.map((q) => [q.id, q.numbered ? ++n : null]) ?? [])
  }, [data])

  if (data === undefined) {
    return (
      <Shell user={user} progress={progress} onLogout={onLogout}>
        {message ? (
          <p className="center error-text">{message.text}</p>
        ) : (
          <p className="center muted">Carregando…</p>
        )}
      </Shell>
    )
  }

  if (data === null) {
    return (
      <Shell user={user} progress={progress} onLogout={onLogout}>
        <div className="center">
          <div className="card done-card">
            <span className="done-mark" aria-hidden="true">
              <Award size={30} strokeWidth={1.6} />
            </span>
            <h2>Tudo avaliado</h2>
            <p className="muted">Não há mais processos pendentes para você. Obrigado pela contribuição.</p>
            <HistoryList onOpen={load} />
            <div className="done-actions">
              <ClosePageButton />
            </div>
          </div>
        </div>
      </Shell>
    )
  }

  const ementa = data.ementas[active]
  const draft = drafts[ementa.id] ?? {}
  const allSaved = data.ementas.every((e) => saved.has(e.id))
  const needsRanking = data.ementas.length > 1
  const canRank = allSaved && !dirty.size

  // Média das notas que o próprio avaliador deu (dica no ranking).
  const scoreOf = (ementaId: number) => {
    const vals = Object.values(drafts[ementaId] ?? {})
      .map((a) => a.scale)
      .filter((v): v is number => v != null)
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null
  }

  const saveRanking = async (ids: number[]) => {
    await api.saveRanking(data.document.id, ids)
    setRankSaved(true)
    await onProgressChange()
    await load()
  }

  const change = (a: (typeof draft)[number]) => {
    setDrafts((d) => ({ ...d, [ementa.id]: { ...d[ementa.id], [a.questionId]: a } }))
    setDirty((s) => new Set(s).add(ementa.id))
    setErrors((e) => {
      const { [a.questionId]: _removed, ...rest } = e
      void _removed
      return rest
    })
  }

  const save = async () => {
    const errs = validate(data.questions, draft)
    setErrors(errs)
    if (Object.keys(errs).length) {
      setMessage({ kind: 'error', text: 'Há perguntas obrigatórias sem resposta.' })
      document.querySelector('.question.has-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    setSaving(true)
    try {
      await api.saveEvaluation(ementa.id, Object.values(draft))
      const nextSaved = new Set(saved).add(ementa.id)
      setSaved(nextSaved)
      setDirty((s) => {
        const n = new Set(s)
        n.delete(ementa.id)
        return n
      })
      setMessage({ kind: 'ok', text: `Ementa ${active + 1} salva.` })
      const nextPending = data.ementas.findIndex((e, i) => i > active && !nextSaved.has(e.id))
      const anyPending = data.ementas.findIndex((e) => !nextSaved.has(e.id))
      const target = nextPending !== -1 ? nextPending : anyPending
      if (target !== -1) {
        setActive(target)
        document.querySelector('.ementa-pane')?.scrollTo({ top: 0, behavior: 'smooth' })
      }
      await onProgressChange()
    } catch (err) {
      setMessage({ kind: 'error', text: (err as Error).message })
    } finally {
      setSaving(false)
    }
  }

  const goTab = (i: number) => {
    setStep('evaluate')
    setActive(i)
    setErrors({})
    setMessage(null)
  }

  return (
    <Shell user={user} progress={progress} onLogout={onLogout}>
      <div className="eval-layout">
        <section className="doc-pane" aria-label="Inteiro teor">
          <header className="pane-head">
            <span className="eyebrow">Inteiro teor</span>
            <h2>{data.document.title}</h2>
            {data.document.process_number && (
              <span className="muted small">Processo {data.document.process_number}</span>
            )}
          </header>
          <div className="doc-text">{data.document.content}</div>
        </section>

        <section className="ementa-pane" aria-label="Avaliação das ementas">
          <nav className="tabs" role="tablist">
            {data.ementas.map((e, i) => (
              <button
                key={e.id}
                role="tab"
                aria-selected={step === 'evaluate' && i === active}
                className={`tab${step === 'evaluate' && i === active ? ' active' : ''}${saved.has(e.id) ? ' saved' : ''}`}
                onClick={() => goTab(i)}
              >
                Ementa {i + 1}
                {dirty.has(e.id) ? (
                  <span className="dot" title="Alterações não salvas" />
                ) : saved.has(e.id) ? (
                  <span className="check" aria-label="salva">✓</span>
                ) : null}
              </button>
            ))}
            {needsRanking && (
              <button
                role="tab"
                aria-selected={step === 'rank'}
                className={`tab rank-tab${step === 'rank' ? ' active' : ''}${rankSaved ? ' saved' : ''}`}
                disabled={!canRank}
                title={canRank ? undefined : 'Avalie e salve todas as ementas para ranquear'}
                onClick={() => {
                  setStep('rank')
                  setMessage(null)
                }}
              >
                Ranking
                {rankSaved && <span className="check" aria-label="salvo">✓</span>}
              </button>
            )}
          </nav>

          {step === 'rank' ? (
            <RankingStep
              key={data.document.id}
              ementas={data.ementas.map((e, i) => ({ id: e.id, content: e.content, label: `Ementa ${i + 1}`, score: scoreOf(e.id) }))}
              initialOrder={rankOrder}
              alreadySaved={rankSaved}
              onChange={setRankOrder}
              onBack={() => setStep('evaluate')}
              onSave={saveRanking}
            />
          ) : (
          <>
          <article className="ementa-text">
            <span className="eyebrow">Ementa {active + 1} de {data.ementas.length}</span>
            <p>{ementa.content}</p>
          </article>

          <div className="questions">
            {data.questions.map((q) => (
              <QuestionField
                key={`${ementa.id}-${q.id}`}
                question={q}
                number={numbers.get(q.id) ?? null}
                value={draft[q.id]}
                required={isRequired(q, draft)}
                error={errors[q.id]}
                onChange={change}
              />
            ))}
          </div>

          <footer className="save-bar">
            {message && (
              <span className={message.kind === 'ok' ? 'ok-text' : 'error-text'}>{message.text}</span>
            )}
            <div className="spacer" />
            {canRank ? (
              needsRanking ? (
                <button className="btn primary" onClick={() => setStep('rank')}>
                  Próximo: ranquear ementas
                  <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              ) : (
                <button className="btn primary" onClick={() => load()}>
                  Próximo processo
                  <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              )
            ) : (
              <button className="btn primary" onClick={save} disabled={saving}>
                {saving
                  ? 'Salvando…'
                  : saved.has(ementa.id)
                    ? 'Atualizar avaliação'
                    : 'Salvar avaliação'}
              </button>
            )}
          </footer>
          </>
          )}
        </section>
      </div>

    </Shell>
  )
}

function HistoryList({ items, onOpen }: { items?: History; onOpen: (id: number) => void }) {
  const [list, setList] = useState<History | null>(items ?? null)
  useEffect(() => {
    if (!items) api.history().then(setList)
  }, [items])
  if (!list) return null
  if (!list.length) return <p className="muted small">Nenhum processo avaliado ainda.</p>
  return (
    <ul className="history">
      {list.map((h) => (
        <li key={h.id}>
          <button className="btn link" onClick={() => onOpen(h.id)}>
            {h.title}
          </button>
          <span className="muted small">
            · {h.complete ? 'concluído' : `${h.done}/${h.total} ementas avaliadas`}
          </span>
        </li>
      ))}
    </ul>
  )
}

function Shell({
  user,
  progress,
  onLogout,
  children,
}: {
  user: User
  progress: Progress
  onLogout: () => void
  children: React.ReactNode
}) {
  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Scale size={18} strokeWidth={1.75} />
          </span>
          <span className="brand-text">
            <span className="brand-title">Avaliação de Ementas</span>
            <span className="brand-sub">Análise de qualidade jurídica</span>
          </span>
        </div>
        <ProgressMeter progress={progress} />
        <div className="spacer" />
        <UserBadge name={user.name ?? ''} />
        <span className="topbar-divider" aria-hidden="true" />
        <ThemeToggle />
        <CopyLinkButton code={user.code} />
        <LogoutButton
          onLogout={onLogout}
          confirm={{
            title: 'Sair deste navegador?',
            body: (
              <>
                <p>
                  Seu progresso fica salvo. Para voltar de onde parou, você vai precisar do seu link pessoal.
                </p>
              </>
            ),
          }}
        />
      </header>
      <main>{children}</main>
    </div>
  )
}
