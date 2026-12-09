import { useCallback, useEffect, useState } from 'react'
import { adminApi, personalLink } from '../api.ts'
import CopyLinkButton from '../CopyLinkButton.tsx'
import { useAsyncAction } from './useAsyncAction.ts'

type UserRow = {
  id: number
  code: string
  name: string | null
  label: string | null
  origin: 'open' | 'invite'
  created_at: string
  first_access_at: string | null
  last_seen_at: string | null
  evaluations: number
}

const fmt = (d: string | null) => (d ? new Date(d).toLocaleString('pt-BR') : '—')

export default function Users() {
  const [rows, setRows] = useState<UserRow[]>([])
  const [created, setCreated] = useState<UserRow[]>([])
  const { run, error, busy } = useAsyncAction()
  const refresh = useCallback(() => run(async () => setRows(await adminApi.get('/users'))), [run])
  useEffect(() => {
    refresh()
  }, [refresh])

  const editLabel = (u: UserRow) => {
    const label = window.prompt('Anotação interna (não aparece para o avaliador):', u.label ?? '')
    if (label === null) return
    run(async () => {
      await adminApi.put(`/users/${u.id}`, { label })
      await refresh()
    })
  }

  return (
    <section>
      <InviteForm
        busy={busy}
        onCreate={(invites) =>
          run(async () => {
            setCreated(await adminApi.post<UserRow[]>('/invites', { invites }))
            await refresh()
          })
        }
      />

      {created.length > 0 && (
        <div className="card editor-card">
          <div className="section-head">
            <h3>{created.length} convite(s) gerado(s)</h3>
            <button
              className="btn"
              onClick={() => {
                const text = created
                  .map((u) => [u.name ?? u.label ?? `#${u.id}`, personalLink(u.code)].join('\t'))
                  .join('\n')
                navigator.clipboard.writeText(text).catch(() => window.prompt('Copie:', text))
              }}
            >
              Copiar todos
            </button>
            <button className="btn link small" onClick={() => setCreated([])}>
              Fechar
            </button>
          </div>
          <ul className="invite-list">
            {created.map((u) => (
              <li key={u.id}>
                <span>{u.name ?? u.label ?? `Convite #${u.id}`}</span>
                <code>{personalLink(u.code)}</code>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="section-head">
        <h2>Avaliadores ({rows.length})</h2>
      </div>
      {error && <p className="error-text">{error}</p>}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>#</th>
              <th>Nome</th>
              <th>Anotação</th>
              <th>Origem</th>
              <th>Avaliações</th>
              <th>Primeiro acesso</th>
              <th>Último acesso</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id}>
                <td>{u.id}</td>
                <td>{u.name ?? <span className="muted">—</span>}</td>
                <td>{u.label}</td>
                <td>
                  {u.origin === 'invite' ? (
                    <span className="badge">Convite</span>
                  ) : (
                    <span className="badge">Aberto</span>
                  )}
                </td>
                <td>{u.evaluations}</td>
                <td className="small">
                  {u.first_access_at ? fmt(u.first_access_at) : <span className="badge">Não acessou</span>}
                </td>
                <td className="small">{fmt(u.last_seen_at)}</td>
                <td className="nowrap">
                  <CopyLinkButton code={u.code} label="Copiar link" title="Link de acesso deste avaliador" compact />
                  <button className="btn link small" onClick={() => editLabel(u)}>
                    Anotação
                  </button>
                  <button
                    className="btn link danger small"
                    onClick={() =>
                      run(async () => {
                        const who = u.name ?? u.label ?? `#${u.id}`
                        if (!confirm(`Excluir ${who} e TODAS as suas avaliações? O link deixa de funcionar.`)) return
                        await adminApi.del(`/users/${u.id}`)
                        await refresh()
                      })
                    }
                  >
                    Excluir
                  </button>
                </td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={8} className="muted">
                  Nenhum avaliador ainda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function InviteForm({
  busy,
  onCreate,
}: {
  busy: boolean
  onCreate: (invites: { name?: string; label?: string }[]) => void
}) {
  const [mode, setMode] = useState<'names' | 'count'>('names')
  const [text, setText] = useState('')
  const [count, setCount] = useState(1)

  const submit = () => {
    if (mode === 'count') {
      return onCreate(Array.from({ length: Math.max(1, Math.min(500, count)) }, () => ({})))
    }
    const invites = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [name, ...rest] = l.split('|')
        return { name: name.trim(), label: rest.join('|').trim() || undefined }
      })
    if (invites.length) {
      onCreate(invites)
      setText('')
    }
  }

  return (
    <div className="card editor-card">
      <h3>Gerar convites</h3>
      <p className="muted small">
        Cada convite é um link único (<code>/?c=…</code>). Quem abre o link entra direto, sem login, e
        continua de onde parou. Se o nome ficar em branco, o avaliador informa na primeira visita.
      </p>
      <div className="checks">
        <label className="check-field">
          <input type="radio" checked={mode === 'names'} onChange={() => setMode('names')} />
          Com nomes
        </label>
        <label className="check-field">
          <input type="radio" checked={mode === 'count'} onChange={() => setMode('count')} />
          Em branco (quantidade)
        </label>
      </div>
      {mode === 'names' ? (
        <label className="field">
          <span>Um por linha — "Nome" ou "Nome | anotação interna"</span>
          <textarea
            rows={4}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={'Maria Silva | TJSP\nJoão Souza'}
          />
        </label>
      ) : (
        <label className="field" style={{ maxWidth: 200 }}>
          <span>Quantidade</span>
          <input type="number" min={1} max={500} value={count} onChange={(e) => setCount(Number(e.target.value))} />
        </label>
      )}
      <div className="row-end">
        <button className="btn primary" onClick={submit} disabled={busy}>
          Gerar convites
        </button>
      </div>
    </div>
  )
}
