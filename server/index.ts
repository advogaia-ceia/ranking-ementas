import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import express, { type NextFunction, type Request, type Response } from 'express'
import { migrate, query, transaction } from './db.ts'
import { evaluationRows, rankingRows, sendCsv, sendXlsx } from './exports.ts'

const PORT = Number(process.env.PORT ?? 3001)
const IS_PROD = process.env.NODE_ENV === 'production'
const ADMIN_TOKEN = process.env.ADMIN_TOKEN ?? (IS_PROD ? '' : 'admin')
if (!ADMIN_TOKEN) throw new Error('Defina ADMIN_TOKEN em produção.')
if (!process.env.ADMIN_TOKEN) console.warn('ADMIN_TOKEN não definido: usando "admin" (apenas dev).')
// Acesso aberto: qualquer pessoa entra informando só o nome. false = apenas por convite.
const OPEN_ACCESS = (process.env.OPEN_ACCESS ?? 'true') !== 'false'
const newCode = () => randomBytes(12).toString('base64url')

const app = express()
app.use(express.json({ limit: '5mb' }))

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const intParam = (v: unknown) => {
  const n = Number(v)
  if (!Number.isInteger(n) || n <= 0) throw new HttpError(400, 'ID inválido')
  return n
}

type User = { id: number; code: string; name: string | null; origin: string }
type AuthedRequest = Request & { user?: User }

// ---------- Auth ----------

async function requireUser(req: AuthedRequest, _res: Response, next: NextFunction) {
  const code = req.header('x-user-code')
  if (!code) throw new HttpError(401, 'Código ausente')
  const [user] = await query<User>(
    `UPDATE users SET last_seen_at = now(), first_access_at = COALESCE(first_access_at, now())
     WHERE code = $1 RETURNING id, code, name, origin`,
    [code],
  )
  if (!user) throw new HttpError(401, 'Código inválido')
  req.user = user
  next()
}

function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  const given = Buffer.from(req.header('x-admin-token') ?? '')
  const expected = Buffer.from(ADMIN_TOKEN)
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new HttpError(401, 'Token de admin inválido')
  }
  next()
}

// ---------- Perguntas ----------

type Question = {
  id: number
  text: string
  help: string | null
  kind: 'scale' | 'choice' | 'text'
  options: any
  allow_not_possible: boolean
  required: boolean
  required_if_question_id: number | null
  required_if_values: string[] | null
  numbered: boolean
  position: number
  active: boolean
}

const activeQuestions = () =>
  query<Question>('SELECT * FROM questions WHERE active ORDER BY position, id')

type AnswerInput = {
  questionId: number
  scale?: number | null
  choice?: string | null
  text?: string | null
  notPossible?: boolean
}

function validateAnswers(questions: Question[], input: AnswerInput[]) {
  const byQ = new Map(input.map((a) => [Number(a.questionId), a]))
  const clean: AnswerInput[] = []
  for (const q of questions) {
    const a = byQ.get(q.id) ?? { questionId: q.id }
    const dep = q.required_if_question_id ? byQ.get(q.required_if_question_id) : undefined
    const required =
      q.required ||
      (!!dep && !!q.required_if_values?.includes(String(dep.choice ?? dep.scale ?? '')))
    const label = `"${q.text}"`

    if (q.kind === 'scale') {
      if (a.notPossible && q.allow_not_possible) {
        clean.push({ questionId: q.id, notPossible: true })
        continue
      }
      const min = q.options?.min ?? 1
      const max = q.options?.max ?? 5
      if (a.scale == null) {
        if (required) throw new HttpError(422, `Responda ${label}`)
      } else if (!Number.isInteger(a.scale) || a.scale < min || a.scale > max) {
        throw new HttpError(422, `Valor inválido em ${label}`)
      }
      clean.push({ questionId: q.id, scale: a.scale ?? null })
    } else if (q.kind === 'choice') {
      const values = (q.options as { value: string }[]).map((o) => o.value)
      if (!a.choice) {
        if (required) throw new HttpError(422, `Responda ${label}`)
      } else if (!values.includes(a.choice)) {
        throw new HttpError(422, `Opção inválida em ${label}`)
      }
      clean.push({ questionId: q.id, choice: a.choice || null })
    } else {
      const text = (a.text ?? '').trim()
      if (!text && required) throw new HttpError(422, `Preencha ${label}`)
      clean.push({ questionId: q.id, text: text || null })
    }
  }
  return clean
}

// ---------- API pública (avaliador) ----------

app.get('/api/config', (_req, res) => {
  res.json({ openAccess: OPEN_ACCESS })
})

// Acesso aberto: cria usuário novo só com o nome.
app.post('/api/users', async (req, res) => {
  if (!OPEN_ACCESS) throw new HttpError(403, 'Acesso apenas por convite')
  const name = String(req.body?.name ?? '').trim()
  if (!name || name.length > 120) throw new HttpError(400, 'Informe seu nome')
  const [user] = await query(
    `INSERT INTO users (code, name, origin, first_access_at, last_seen_at)
     VALUES ($1, $2, 'open', now(), now()) RETURNING id, code, name, origin`,
    [newCode(), name],
  )
  res.status(201).json(user)
})

// Estado por documento para um usuário. Concluído = todas as ementas ativas avaliadas
// e, se houver 2+ ementas, ranking salvo para todas.
const DOC_STATUS_SQL = `
  SELECT d.id,
         count(e.id)::int AS total,
         count(ev.id)::int AS evaluated,
         count(r.ementa_id)::int AS ranked,
         (count(ev.id) = count(e.id) AND (count(e.id) < 2 OR count(r.ementa_id) = count(e.id))) AS complete
  FROM documents d
  JOIN ementas e ON e.document_id = d.id AND e.active
  LEFT JOIN evaluations ev ON ev.ementa_id = e.id AND ev.user_id = $1
  LEFT JOIN rankings r ON r.ementa_id = e.id AND r.user_id = $1
  WHERE d.active
  GROUP BY d.id`

// Processos concluídos e etapas (1 por ementa avaliada + 1 pelo ranking de cada processo).
const PROGRESS_SQL = `
  SELECT count(*)::int AS total,
         count(*) FILTER (WHERE complete)::int AS done,
         coalesce(sum(total + CASE WHEN total > 1 THEN 1 ELSE 0 END), 0)::int AS steps_total,
         coalesce(sum(evaluated + CASE WHEN total > 1 AND ranked = total THEN 1 ELSE 0 END), 0)::int AS steps_done
  FROM (${DOC_STATUS_SQL}) s`

app.get('/api/me', requireUser, async (req: AuthedRequest, res) => {
  const [progress] = await query(PROGRESS_SQL, [req.user!.id])
  res.json({ user: req.user, progress })
})

// Convidado informa/corrige o nome.
app.put('/api/me', requireUser, async (req: AuthedRequest, res) => {
  const name = String(req.body?.name ?? '').trim()
  if (!name || name.length > 120) throw new HttpError(400, 'Informe seu nome')
  const [user] = await query(
    'UPDATE users SET name = $2 WHERE id = $1 RETURNING id, code, name, origin',
    [req.user!.id, name],
  )
  res.json(user)
})

async function loadDocumentForUser(userId: number, documentId: number) {
  const [document] = await query(
    `SELECT id, title, process_number, content FROM documents WHERE id = $1 AND active`,
    [documentId],
  )
  if (!document) return null
  // Ordem embaralhada, mas estável por usuário (evita viés de posição).
  const ementas = await query(
    `SELECT e.id, e.content, ev.id AS evaluation_id
     FROM ementas e
     LEFT JOIN evaluations ev ON ev.ementa_id = e.id AND ev.user_id = $1
     WHERE e.document_id = $2 AND e.active
     ORDER BY md5($1::text || '-' || e.id::text)`,
    [userId, documentId],
  )
  const ranking = await query<{ ementa_id: number }>(
    `SELECT r.ementa_id FROM rankings r JOIN ementas e ON e.id = r.ementa_id AND e.active
     WHERE r.user_id = $1 AND r.document_id = $2 ORDER BY r.position`,
    [userId, documentId],
  )
  const answers = await query(
    `SELECT ev.ementa_id, a.question_id, a.scale_value, a.choice_value, a.text_value, a.not_possible
     FROM evaluations ev JOIN answers a ON a.evaluation_id = ev.id
     JOIN ementas e ON e.id = ev.ementa_id
     WHERE ev.user_id = $1 AND e.document_id = $2`,
    [userId, documentId],
  )
  return {
    document,
    ementas,
    answers,
    // Só vale se cobre todas as ementas ativas atuais.
    ranking: ranking.length === ementas.length ? ranking.map((r) => r.ementa_id) : null,
    questions: await activeQuestions(),
  }
}

app.get('/api/next', requireUser, async (req: AuthedRequest, res) => {
  const userId = req.user!.id
  // Prioridade: documento já iniciado pelo usuário; depois o menos avaliado (equilibra cobertura).
  const [next] = await query<{ id: number }>(
    `SELECT s.id
     FROM (${DOC_STATUS_SQL}) s
     JOIN documents d ON d.id = s.id
     WHERE NOT s.complete
     ORDER BY
       (s.evaluated > 0) DESC,
       (SELECT count(DISTINCT ev.user_id) FROM evaluations ev JOIN ementas e ON e.id = ev.ementa_id
        WHERE e.document_id = d.id) ASC,
       d.id
     LIMIT 1`,
    [userId],
  )
  res.json(next ? await loadDocumentForUser(userId, next.id) : null)
})

app.get('/api/documents/:id', requireUser, async (req: AuthedRequest, res) => {
  const data = await loadDocumentForUser(req.user!.id, intParam(req.params.id))
  if (!data) throw new HttpError(404, 'Documento não encontrado')
  res.json(data)
})

app.get('/api/history', requireUser, async (req: AuthedRequest, res) => {
  res.json(
    await query(
      `SELECT d.id, d.title, d.process_number, s.evaluated AS done, s.total, s.complete,
              (SELECT max(ev.updated_at) FROM evaluations ev JOIN ementas e ON e.id = ev.ementa_id
               WHERE e.document_id = d.id AND ev.user_id = $1) AS last_update
       FROM (${DOC_STATUS_SQL}) s
       JOIN documents d ON d.id = s.id
       WHERE s.evaluated > 0
       ORDER BY last_update DESC`,
      [req.user!.id],
    ),
  )
})

// Ranking: lista de ids das ementas, da melhor para a pior.
app.put('/api/rankings/:documentId', requireUser, async (req: AuthedRequest, res) => {
  const documentId = intParam(req.params.documentId)
  const userId = req.user!.id
  const ids: number[] = Array.isArray(req.body?.ementaIds) ? req.body.ementaIds.map(Number) : []
  const active = await query<{ id: number; evaluated: boolean }>(
    `SELECT e.id, EXISTS (SELECT 1 FROM evaluations ev WHERE ev.ementa_id = e.id AND ev.user_id = $2) AS evaluated
     FROM ementas e JOIN documents d ON d.id = e.document_id AND d.active
     WHERE e.document_id = $1 AND e.active`,
    [documentId, userId],
  )
  if (!active.length) throw new HttpError(404, 'Documento não encontrado')
  const expected = new Set(active.map((e) => e.id))
  if (ids.length !== expected.size || new Set(ids).size !== ids.length || !ids.every((id) => expected.has(id))) {
    throw new HttpError(422, 'O ranking deve conter todas as ementas, uma vez cada')
  }
  if (active.some((e) => !e.evaluated)) throw new HttpError(422, 'Avalie todas as ementas antes de ranquear')

  await transaction(async (c) => {
    await c.query('DELETE FROM rankings WHERE user_id = $1 AND document_id = $2', [userId, documentId])
    for (const [i, id] of ids.entries()) {
      await c.query(
        'INSERT INTO rankings (user_id, document_id, ementa_id, position) VALUES ($1, $2, $3, $4)',
        [userId, documentId, id, i + 1],
      )
    }
  })
  res.json({ ok: true })
})

app.put('/api/evaluations/:ementaId', requireUser, async (req: AuthedRequest, res) => {
  const ementaId = intParam(req.params.ementaId)
  const [ementa] = await query(
    `SELECT e.id FROM ementas e JOIN documents d ON d.id = e.document_id
     WHERE e.id = $1 AND e.active AND d.active`,
    [ementaId],
  )
  if (!ementa) throw new HttpError(404, 'Ementa não encontrada')
  const clean = validateAnswers(await activeQuestions(), req.body?.answers ?? [])

  await transaction(async (c) => {
    const { rows } = await c.query<{ id: number }>(
      `INSERT INTO evaluations (user_id, ementa_id) VALUES ($1, $2)
       ON CONFLICT (user_id, ementa_id) DO UPDATE SET updated_at = now()
       RETURNING id`,
      [req.user!.id, ementaId],
    )
    const evaluationId = rows[0].id
    await c.query('DELETE FROM answers WHERE evaluation_id = $1', [evaluationId])
    for (const a of clean) {
      await c.query(
        `INSERT INTO answers (evaluation_id, question_id, scale_value, choice_value, text_value, not_possible)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [evaluationId, a.questionId, a.scale ?? null, a.choice ?? null, a.text ?? null, !!a.notPossible],
      )
    }
  })
  res.json({ ok: true })
})

// ---------- API admin ----------

const admin = express.Router()
admin.use(requireAdmin)

const pick = (body: any, fields: string[]) => {
  const out: Record<string, unknown> = {}
  for (const f of fields) if (body?.[f] !== undefined) out[f] = body[f]
  return out
}

async function updateRow(table: string, id: number, data: Record<string, unknown>) {
  const keys = Object.keys(data)
  if (!keys.length) throw new HttpError(400, 'Nada para atualizar')
  const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(', ')
  const values = keys.map((k) =>
    k === 'options' ? JSON.stringify(data[k]) : data[k],
  )
  const [row] = await query(
    `UPDATE ${table} SET ${sets}, updated_at = now() WHERE id = $1 RETURNING *`,
    [id, ...values],
  )
  if (!row) throw new HttpError(404, 'Registro não encontrado')
  return row
}

async function deleteRow(table: string, id: number) {
  try {
    const rows = await query(`DELETE FROM ${table} WHERE id = $1 RETURNING id`, [id])
    if (!rows.length) throw new HttpError(404, 'Registro não encontrado')
  } catch (err: any) {
    if (err?.code === '23503' || err?.code === '23001') {
      throw new HttpError(
        409,
        'Há avaliações ou ementas vinculadas. Desative o registro em vez de excluir.',
      )
    }
    throw err
  }
}

// Inteiro teor
const DOC_FIELDS = ['title', 'process_number', 'content', 'active']

admin.get('/documents', async (_req, res) => {
  res.json(
    await query(
      `SELECT d.id, d.title, d.process_number, d.active, d.created_at,
              length(d.content) AS content_length,
              (SELECT count(*)::int FROM ementas e WHERE e.document_id = d.id) AS ementas_count,
              (SELECT count(DISTINCT ev.user_id)::int FROM evaluations ev
                 JOIN ementas e ON e.id = ev.ementa_id WHERE e.document_id = d.id) AS evaluators
       FROM documents d ORDER BY d.id DESC`,
    ),
  )
})

admin.get('/documents/:id', async (req, res) => {
  const id = intParam(req.params.id)
  const [doc] = await query('SELECT * FROM documents WHERE id = $1', [id])
  if (!doc) throw new HttpError(404, 'Documento não encontrado')
  const ementas = await query(
    `SELECT e.*,
            (SELECT count(*)::int FROM evaluations ev WHERE ev.ementa_id = e.id) AS evaluations,
            (SELECT count(*)::int FROM rankings r WHERE r.ementa_id = e.id) AS rank_count,
            (SELECT round(avg(r.position), 2)::float FROM rankings r WHERE r.ementa_id = e.id) AS avg_rank
     FROM ementas e WHERE e.document_id = $1 ORDER BY e.id`,
    [id],
  )
  res.json({ ...doc, ementas })
})

// Todas as respostas dadas às ementas de um documento (uma linha por resposta).
admin.get('/documents/:id/answers', async (req, res) => {
  res.json(
    await query(
      `SELECT ev.id AS evaluation_id, ev.ementa_id, ev.updated_at, u.id AS user_id, u.name AS user_name,
              a.question_id, a.scale_value, a.choice_value, a.text_value, a.not_possible
       FROM evaluations ev
       JOIN ementas e ON e.id = ev.ementa_id
       JOIN users u ON u.id = ev.user_id
       JOIN answers a ON a.evaluation_id = ev.id
       WHERE e.document_id = $1
       ORDER BY ev.updated_at DESC, a.question_id`,
      [intParam(req.params.id)],
    ),
  )
})

admin.post('/documents', async (req, res) => {
  const { title, process_number, content, active = true, ementas = [] } = req.body ?? {}
  if (!title || !content) throw new HttpError(400, 'Título e inteiro teor são obrigatórios')
  const doc = await transaction(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO documents (title, process_number, content, active) VALUES ($1, $2, $3, $4) RETURNING *`,
      [title, process_number || null, content, active],
    )
    for (const e of ementas as { content: string; source?: string }[]) {
      if (!e?.content?.trim()) continue
      await c.query('INSERT INTO ementas (document_id, content, source) VALUES ($1, $2, $3)', [
        rows[0].id,
        e.content,
        e.source || null,
      ])
    }
    return rows[0]
  })
  res.status(201).json(doc)
})

admin.put('/documents/:id', async (req, res) => {
  res.json(await updateRow('documents', intParam(req.params.id), pick(req.body, DOC_FIELDS)))
})

admin.delete('/documents/:id', async (req, res) => {
  await deleteRow('documents', intParam(req.params.id))
  res.status(204).end()
})

// Ementas
admin.post('/ementas', async (req, res) => {
  const { document_id, content, source, active = true } = req.body ?? {}
  if (!document_id || !content) throw new HttpError(400, 'Documento e conteúdo são obrigatórios')
  const [row] = await query(
    'INSERT INTO ementas (document_id, content, source, active) VALUES ($1, $2, $3, $4) RETURNING *',
    [document_id, content, source || null, active],
  )
  res.status(201).json(row)
})

admin.put('/ementas/:id', async (req, res) => {
  res.json(
    await updateRow('ementas', intParam(req.params.id), pick(req.body, ['content', 'source', 'active'])),
  )
})

admin.delete('/ementas/:id', async (req, res) => {
  await deleteRow('ementas', intParam(req.params.id))
  res.status(204).end()
})

// Perguntas
const Q_FIELDS = [
  'text',
  'help',
  'kind',
  'options',
  'allow_not_possible',
  'required',
  'required_if_question_id',
  'required_if_values',
  'numbered',
  'position',
  'active',
]

admin.get('/questions', async (_req, res) => {
  res.json(await query('SELECT * FROM questions ORDER BY position, id'))
})

admin.post('/questions', async (req, res) => {
  const data = pick(req.body, Q_FIELDS)
  if (!data.text || !data.kind) throw new HttpError(400, 'Texto e tipo são obrigatórios')
  if (data.options !== undefined) data.options = JSON.stringify(data.options)
  const keys = Object.keys(data)
  const [row] = await query(
    `INSERT INTO questions (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
    Object.values(data),
  )
  res.status(201).json(row)
})

admin.put('/questions/:id', async (req, res) => {
  res.json(await updateRow('questions', intParam(req.params.id), pick(req.body, Q_FIELDS)))
})

admin.delete('/questions/:id', async (req, res) => {
  await deleteRow('questions', intParam(req.params.id))
  res.status(204).end()
})

// Usuários
admin.get('/users', async (_req, res) => {
  res.json(
    await query(
      `SELECT u.id, u.code, u.name, u.label, u.origin, u.created_at, u.first_access_at, u.last_seen_at,
              count(ev.id)::int AS evaluations
       FROM users u LEFT JOIN evaluations ev ON ev.user_id = u.id
       GROUP BY u.id ORDER BY u.created_at DESC`,
    ),
  )
})

// Convites: cria usuários com código; o link é /?c=<code>
admin.post('/invites', async (req, res) => {
  const entries: { name?: string; label?: string }[] = Array.isArray(req.body?.invites)
    ? req.body.invites
    : [{}]
  if (!entries.length || entries.length > 500) throw new HttpError(400, 'Entre 1 e 500 convites')
  const created = await transaction(async (c) => {
    const out = []
    for (const e of entries) {
      const { rows } = await c.query(
        `INSERT INTO users (code, name, label, origin) VALUES ($1, $2, $3, 'invite') RETURNING *`,
        [newCode(), e.name?.trim() || null, e.label?.trim() || null],
      )
      out.push(rows[0])
    }
    return out
  })
  res.status(201).json(created)
})

admin.put('/users/:id', async (req, res) => {
  const data = pick(req.body, ['name', 'label'])
  const keys = Object.keys(data)
  if (!keys.length) throw new HttpError(400, 'Nada para atualizar')
  const [row] = await query(
    `UPDATE users SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1 RETURNING *`,
    [intParam(req.params.id), ...keys.map((k) => String(data[k] ?? '').trim() || null)],
  )
  if (!row) throw new HttpError(404, 'Usuário não encontrado')
  res.json(row)
})

admin.delete('/users/:id', async (req, res) => {
  await deleteRow('users', intParam(req.params.id))
  res.status(204).end()
})

// Resultados: média por ementa e pergunta de escala
admin.get('/results', async (_req, res) => {
  const rows = await query(
    `SELECT d.id AS document_id, d.title, d.process_number, e.id AS ementa_id,
            e.source, q.id AS question_id, q.kind,
            count(a.*)::int AS n,
            round(avg(a.scale_value), 2)::float AS avg,
            count(*) FILTER (WHERE a.not_possible)::int AS not_possible
     FROM ementas e
     JOIN documents d ON d.id = e.document_id
     JOIN evaluations ev ON ev.ementa_id = e.id
     JOIN answers a ON a.evaluation_id = ev.id
     JOIN questions q ON q.id = a.question_id AND q.kind <> 'text'
     GROUP BY d.id, e.id, q.id
     ORDER BY d.id, e.id, q.position`,
  )
  const choices = await query(
    `SELECT ev.ementa_id, a.question_id, a.choice_value, count(*)::int AS n
     FROM answers a JOIN evaluations ev ON ev.id = a.evaluation_id
     WHERE a.choice_value IS NOT NULL
     GROUP BY 1, 2, 3`,
  )
  const ranks = await query(
    `SELECT ementa_id, count(*)::int AS n, round(avg(position), 2)::float AS avg_rank,
            count(*) FILTER (WHERE position = 1)::int AS first_place
     FROM rankings GROUP BY ementa_id`,
  )
  const texts = await query(
    `SELECT ev.ementa_id, a.question_id, a.text_value,
            ev.updated_at AS answered_at, u.name AS user_name
     FROM answers a
     JOIN evaluations ev ON ev.id = a.evaluation_id
     JOIN users u ON u.id = ev.user_id
     WHERE a.text_value IS NOT NULL AND btrim(a.text_value) <> ''
     ORDER BY ev.ementa_id, a.question_id, ev.updated_at`,
  )
  res.json({ rows, choices, ranks, texts })
})

// Exportação completa (formato longo, uma linha por resposta)
admin.get('/export.csv', async (_req, res) => {
  sendCsv(res, await evaluationRows(), 'avaliacoes.csv')
})

admin.get('/export-rankings.csv', async (_req, res) => {
  sendCsv(res, await rankingRows(), 'rankings.csv')
})

admin.get('/export.xlsx', async (_req, res) => {
  await sendXlsx(res, 'resultados.xlsx')
})

app.use('/api/admin', admin)

// ---------- Frontend (produção) ----------

const dist = path.resolve(import.meta.dirname, '..', 'dist')
if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express exige 4 args
app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message })
  console.error(err)
  res.status(500).json({ error: 'Erro interno' })
})

await migrate()
app.listen(PORT, () => console.log(`API em http://localhost:${PORT}`))
