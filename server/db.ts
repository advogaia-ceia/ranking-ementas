import { readFileSync } from 'node:fs'
import pg from 'pg'

const connectionString =
  process.env.DATABASE_URL ?? 'postgres://user:password@localhost:5432/mydatabase'

// Bancos remotos (ex.: URL externa do Render) exigem SSL. Hosts locais e
// hostnames internos sem domínio (ex.: "dpg-xxxx-a" no Render) não usam.
// DATABASE_SSL=true|false força o comportamento.
function useSsl(url: string): boolean {
  const flag = process.env.DATABASE_SSL
  if (flag) return flag === 'true'
  const host = new URL(url).hostname
  return host.includes('.') && host !== '127.0.0.1'
}

export const pool = new pg.Pool({
  connectionString,
  ssl: useSsl(connectionString) ? { rejectUnauthorized: true } : undefined,
})

// Clientes ociosos podem falhar (ex.: reinício do Postgres). Sem este handler,
// o evento 'error' do pool derruba o processo inteiro.
pool.on('error', (err) => {
  console.error('Erro no pool do Postgres:', err.message)
})

export async function query<T extends pg.QueryResultRow = any>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  const res = await pool.query<T>(text, params)
  return res.rows
}

export async function transaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
}

const SCALE = { min: 1, max: 5, minLabel: 'Discordo totalmente', maxLabel: 'Concordo totalmente' }

const DEFAULT_QUESTIONS = [
  'A ementa representa corretamente o resultado do julgamento?',
  'As informações apresentadas são sustentadas pelo inteiro teor?',
  'As informações juridicamente essenciais foram preservadas?',
  'A fundamentação jurídica foi apresentada corretamente?',
  'A ementa apresenta clareza e adequação à linguagem jurídica?',
]

const SEVERITY_OPTIONS = [
  { value: 'nenhum', label: 'Nenhum erro identificado' },
  { value: 'leve', label: 'Leve — não compromete o significado jurídico' },
  { value: 'material', label: 'Material — prejudica a compreensão da decisão' },
  { value: 'critico', label: 'Crítico — altera substancialmente o significado jurídico' },
  { value: 'indeterminavel', label: 'Indeterminável' },
]

export async function migrate() {
  const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
  await pool.query(sql)

  const [{ count }] = await query<{ count: string }>('SELECT count(*) FROM questions')
  if (Number(count) > 0) return

  await transaction(async (c) => {
    let pos = 0
    for (const text of DEFAULT_QUESTIONS) {
      await c.query(
        `INSERT INTO questions (text, kind, options, allow_not_possible, required, numbered, position)
         VALUES ($1, 'scale', $2, TRUE, TRUE, TRUE, $3)`,
        [text, SCALE, pos++],
      )
    }
    const severity = await c.query<{ id: number }>(
      `INSERT INTO questions (text, kind, options, allow_not_possible, required, numbered, position)
       VALUES ($1, 'choice', $2, FALSE, TRUE, FALSE, $3) RETURNING id`,
      ['Qual é a gravidade do pior erro identificado?', JSON.stringify(SEVERITY_OPTIONS), pos++],
    )
    await c.query(
      `INSERT INTO questions (text, help, kind, allow_not_possible, required,
                              required_if_question_id, required_if_values, numbered, position)
       VALUES ($1, $2, 'text', FALSE, FALSE, $3, $4, FALSE, $5)`,
      [
        'Justificativa e trecho do inteiro teor que evidencia o problema',
        'Obrigatória quando algum erro for identificado.',
        severity.rows[0].id,
        ['leve', 'material', 'critico'],
        pos,
      ],
    )
  })
  console.log('Perguntas padrão criadas.')
}
