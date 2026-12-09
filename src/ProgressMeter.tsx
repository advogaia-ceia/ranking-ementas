import type { Progress } from './api.ts'

/** Barra de progresso por etapas: cada ementa avaliada + o ranking de cada processo. */
export default function ProgressMeter({ progress }: { progress: Progress }) {
  const { steps_done: done, steps_total: total } = progress
  const pct = total ? Math.round((done / total) * 100) : 0
  const finished = total > 0 && done >= total

  return (
    <div className={`meter${finished ? ' is-done' : ''}`}>
      <div className="meter-head">
        <span className="meter-label">
          <strong>{progress.done}</strong>
          <span className="meter-long">
            {' '}
            de {progress.total} processo{progress.total === 1 ? '' : 's'} concluído{progress.total === 1 ? '' : 's'}
          </span>
          <span className="meter-short">/{progress.total}</span>
        </span>
        <span className="meter-pct">{pct}%</span>
      </div>
      <div
        className="meter-track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
        aria-valuetext={`${done} de ${total} etapas (${pct}%)`}
        title={`${done} de ${total} etapas: cada ementa avaliada e o ranking de cada processo`}
      >
        <div className="meter-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}
