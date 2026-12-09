import type { Response } from 'express'
import writeXlsxFile, { type Cell, type Row } from 'write-excel-file/node'
import { query } from './db.ts'

type ExportRow = Record<string, unknown>

const WIDE_COLUMNS = new Set([
  'ementa_conteudo',
  'documento_titulo',
  'pergunta',
  'pergunta_ajuda',
  'pergunta_opcoes',
  'pergunta_condicional_valores',
  'texto',
  'nome',
  'anotacao',
])

const WIDTHS: Record<string, number> = {
  usuario_id: 10,
  usuario_codigo: 34,
  nome: 28,
  anotacao: 30,
  usuario_origem: 14,
  documento_id: 10,
  documento_titulo: 48,
  processo: 24,
  documento_ativo: 12,
  ementa_id: 10,
  ementa_conteudo: 60,
  origem_ementa: 20,
  ementa_ativa: 12,
  avaliacao_id: 12,
  pergunta_id: 10,
  pergunta: 55,
  pergunta_ajuda: 50,
  pergunta_tipo: 14,
  pergunta_opcoes: 50,
  pergunta_permite_nao_possivel: 18,
  pergunta_obrigatoria: 14,
  pergunta_condicional_id: 14,
  pergunta_condicional_valores: 30,
  pergunta_numerada: 12,
  pergunta_posicao: 10,
  pergunta_ativa: 10,
  nota: 8,
  nao_possivel: 12,
  opcao: 20,
  texto: 60,
  posicao: 10,
  total_ementas: 12,
}

const DATE_COLUMNS = new Set([
  'usuario_criado_em',
  'usuario_primeiro_acesso_em',
  'usuario_ultimo_acesso_em',
  'documento_criado_em',
  'documento_atualizado_em',
  'ementa_criada_em',
  'ementa_atualizada_em',
  'avaliacao_criada_em',
  'respondido_em',
  'pergunta_criada_em',
  'pergunta_atualizada_em',
])

export async function evaluationRows(): Promise<ExportRow[]> {
  return query<ExportRow>(
    `SELECT u.id AS usuario_id, u.code AS usuario_codigo, u.name AS nome, u.label AS anotacao,
            u.origin AS usuario_origem, u.created_at AS usuario_criado_em,
            u.first_access_at AS usuario_primeiro_acesso_em, u.last_seen_at AS usuario_ultimo_acesso_em,
            d.id AS documento_id, d.title AS documento_titulo, d.process_number AS processo,
            d.active AS documento_ativo, d.created_at AS documento_criado_em, d.updated_at AS documento_atualizado_em,
            e.id AS ementa_id, e.content AS ementa_conteudo, e.source AS origem_ementa,
            e.active AS ementa_ativa, e.created_at AS ementa_criada_em, e.updated_at AS ementa_atualizada_em,
            ev.id AS avaliacao_id, ev.created_at AS avaliacao_criada_em, ev.updated_at AS respondido_em,
            q.id AS pergunta_id, q.text AS pergunta, q.help AS pergunta_ajuda, q.kind AS pergunta_tipo,
            q.options::text AS pergunta_opcoes, q.allow_not_possible AS pergunta_permite_nao_possivel,
            q.required AS pergunta_obrigatoria, q.required_if_question_id AS pergunta_condicional_id,
            array_to_string(q.required_if_values, '|') AS pergunta_condicional_valores,
            q.numbered AS pergunta_numerada, q.position AS pergunta_posicao, q.active AS pergunta_ativa,
            q.created_at AS pergunta_criada_em, q.updated_at AS pergunta_atualizada_em,
            a.scale_value AS nota, a.not_possible AS nao_possivel, a.choice_value AS opcao, a.text_value AS texto
     FROM answers a
     JOIN evaluations ev ON ev.id = a.evaluation_id
     JOIN users u ON u.id = ev.user_id
     JOIN ementas e ON e.id = ev.ementa_id
     JOIN documents d ON d.id = e.document_id
     JOIN questions q ON q.id = a.question_id
     ORDER BY ev.updated_at, ev.id, q.position`,
  )
}

export async function rankingRows(): Promise<ExportRow[]> {
  return query<ExportRow>(
    `SELECT u.id AS usuario_id, u.code AS usuario_codigo, u.name AS nome, u.label AS anotacao,
            u.origin AS usuario_origem, u.created_at AS usuario_criado_em,
            u.first_access_at AS usuario_primeiro_acesso_em, u.last_seen_at AS usuario_ultimo_acesso_em,
            d.id AS documento_id, d.title AS documento_titulo, d.process_number AS processo,
            d.active AS documento_ativo, d.created_at AS documento_criado_em, d.updated_at AS documento_atualizado_em,
            e.id AS ementa_id, e.content AS ementa_conteudo, e.source AS origem_ementa,
            e.active AS ementa_ativa, e.created_at AS ementa_criada_em, e.updated_at AS ementa_atualizada_em,
            r.position AS posicao,
            count(*) OVER (PARTITION BY r.user_id, r.document_id)::int AS total_ementas,
            r.updated_at AS respondido_em
     FROM rankings r
     JOIN users u ON u.id = r.user_id
     JOIN ementas e ON e.id = r.ementa_id
     JOIN documents d ON d.id = r.document_id
     ORDER BY d.id, u.id, r.position`,
  )
}

export function sendCsv(res: Response, rows: ExportRow[], filename: string) {
  const cols = rows.length ? Object.keys(rows[0]) : ['vazio']
  const esc = (v: unknown) => {
    if (v == null) return ''
    const s = v instanceof Date ? v.toISOString() : String(v)
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n')
  res.setHeader('Content-Type', 'text/csv; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send('﻿' + csv)
}

function cell(key: string, value: unknown): Cell {
  if (value == null) return null
  if (value instanceof Date) return { value, type: Date, alignVertical: 'top' }
  if (typeof value === 'boolean') return { value, type: Boolean, alignVertical: 'top' }
  if (typeof value === 'number') return { value, type: Number, alignVertical: 'top' }
  const text = Array.isArray(value) ? value.join('|') : typeof value === 'object' ? JSON.stringify(value) : String(value)
  return { value: text, type: String, alignVertical: 'top', wrap: WIDE_COLUMNS.has(key) }
}

function sheet(name: string, rows: ExportRow[]) {
  const keys = Object.keys(rows[0] ?? {})
  if (!keys.length) return { sheet: name, data: [['Nenhum dado']] }
  const header: Row = keys.map((key) => ({
    value: key,
    fontWeight: 'bold',
    textColor: '#FFFFFF',
    backgroundColor: '#1E3A5F',
    alignVertical: 'center',
    height: 24,
  }))
  const data: Row[] = [header, ...rows.map((row) => keys.map((key) => cell(key, row[key])))]
  const columns = keys.map((key) => ({ width: WIDTHS[key] ?? (DATE_COLUMNS.has(key) ? 22 : 16) }))
  return { sheet: name, data, columns, dateFormat: 'yyyy-mm-dd hh:mm:ss', stickyRowsCount: 1 }
}

export async function sendXlsx(res: Response, filename: string) {
  const [evaluations, rankings] = await Promise.all([evaluationRows(), rankingRows()])
  const sheets = [sheet('Avaliações', evaluations), sheet('Rankings', rankings)]
  const buffer = await writeXlsxFile(sheets, { fontFamily: 'Arial', fontSize: 10 }).toBuffer()
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
  res.send(buffer)
}
