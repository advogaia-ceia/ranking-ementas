export type Question = {
  id: number
  text: string
  help: string | null
  kind: 'scale' | 'choice' | 'text'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  options: any
  allow_not_possible: boolean
  required: boolean
  required_if_question_id: number | null
  required_if_values: string[] | null
  numbered: boolean
  position: number
  active: boolean
}

export type Answer = {
  questionId: number
  scale?: number | null
  choice?: string | null
  text?: string | null
  notPossible?: boolean
}

export type EvaluationPayload = {
  document: { id: number; title: string; process_number: string | null; content: string }
  ementas: { id: number; content: string; evaluation_id: number | null }[]
  answers: {
    ementa_id: number
    question_id: number
    scale_value: number | null
    choice_value: string | null
    text_value: string | null
    not_possible: boolean
  }[]
  /** Ids das ementas na ordem do ranking salvo (melhor primeiro), ou null. */
  ranking: number[] | null
  questions: Question[]
}

export type Progress = {
  /** processos */
  total: number
  done: number
  /** etapas: cada ementa avaliada + o ranking de cada processo */
  steps_total: number
  steps_done: number
}

export type User = { id: number; code: string; name: string | null; origin: 'open' | 'invite' }

const USER_KEY = 'ementas.userCode'
const ADMIN_KEY = 'ementas.adminToken'

function storage(kind: 'local' | 'session') {
  try {
    return kind === 'local' ? window.localStorage : window.sessionStorage
  } catch {
    return null
  }
}

export const userCode = {
  get: () => storage('local')?.getItem(USER_KEY) ?? null,
  set: (t: string) => storage('local')?.setItem(USER_KEY, t),
  clear: () => storage('local')?.removeItem(USER_KEY),
}

export const adminToken = {
  get: () => storage('session')?.getItem(ADMIN_KEY) ?? null,
  set: (t: string) => storage('session')?.setItem(ADMIN_KEY, t),
  clear: () => storage('session')?.removeItem(ADMIN_KEY),
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(method: string, url: string, body?: unknown, admin = false): Promise<T> {
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const token = admin ? adminToken.get() : userCode.get()
  if (token) headers[admin ? 'x-admin-token' : 'x-user-code'] = token
  const res = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 204) return undefined as T
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Erro ${res.status}`)
  return data as T
}

export const api = {
  config: () => request<{ openAccess: boolean }>('GET', '/api/config'),
  createUser: (name: string) => request<User>('POST', '/api/users', { name }),
  setName: (name: string) => request<User>('PUT', '/api/me', { name }),
  me: () =>
    request<{ user: User; progress: Progress }>('GET', '/api/me'),
  next: () => request<EvaluationPayload | null>('GET', '/api/next'),
  document: (id: number) => request<EvaluationPayload>('GET', `/api/documents/${id}`),
  history: () =>
    request<
      {
        id: number
        title: string
        process_number: string | null
        done: number
        total: number
        complete: boolean
      }[]
    >('GET', '/api/history'),
  saveRanking: (documentId: number, ementaIds: number[]) =>
    request<{ ok: true }>('PUT', `/api/rankings/${documentId}`, { ementaIds }),
  saveEvaluation: (ementaId: number, answers: Answer[]) =>
    request<{ ok: true }>('PUT', `/api/evaluations/${ementaId}`, { answers }),
}

export const adminApi = {
  get: <T>(path: string) => request<T>('GET', `/api/admin${path}`, undefined, true),
  post: <T>(path: string, body: unknown) => request<T>('POST', `/api/admin${path}`, body, true),
  put: <T>(path: string, body: unknown) => request<T>('PUT', `/api/admin${path}`, body, true),
  del: (path: string) => request<void>('DELETE', `/api/admin${path}`, undefined, true),
  download: async (path: string, filename: string) => {
    const res = await fetch(`/api/admin${path}`, {
      headers: { 'x-admin-token': adminToken.get() ?? '' },
    })
    if (!res.ok) throw new ApiError(res.status, 'Falha no download')
    const url = URL.createObjectURL(await res.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    URL.revokeObjectURL(url)
  },
}

/** Link pessoal do avaliador. Funciona a partir da tela do avaliador ou do /admin. */
export function personalLink(code: string) {
  const base = window.location.pathname.replace(/\/admin\/?$/, '/').replace(/[^/]*$/, '')
  return `${window.location.origin}${base}?c=${encodeURIComponent(code)}`
}
