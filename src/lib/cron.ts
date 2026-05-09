// Hermes Express Cron API — wraps the companion bridge cron endpoints

const isTauri = typeof window !== 'undefined' && '__TAURI__' in window
const BRIDGE_BASE = isTauri ? 'http://localhost:8643' : '/bridge'
const API_KEY = import.meta.env.VITE_HERMES_API_KEY || ''

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (API_KEY) h['Authorization'] = `Bearer ${API_KEY}`
  return h
}

export interface CronJob {
  id: string
  status?: string
  active?: boolean
  name?: string
  schedule?: string
  repeat?: string
  next_run?: string
  last_run?: string | null
  last_status?: string | null
  deliver?: string
  skills?: string[]
  script?: string
  workdir?: string
  prompt_preview?: string
}

export interface CronJobInput {
  name?: string
  schedule?: string
  prompt?: string
  deliver?: string
  repeat?: string | number
  skills?: string[]
  script?: string
  no_agent?: boolean
  workdir?: string
}

interface CronListResponse {
  ok?: boolean
  jobs?: CronJob[]
  error?: string | null
}

interface CronActionResponse {
  ok?: boolean
  output?: string
  error?: string | null
}

async function parseResponse<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}))
  if (!res.ok || data?.ok === false) {
    throw new Error(data?.error || `Cron request failed (${res.status})`)
  }
  return data as T
}

export async function fetchCronJobs(): Promise<CronJob[]> {
  const res = await fetch(`${BRIDGE_BASE}/v1/cron`, { headers: headers() })
  const data = await parseResponse<CronListResponse>(res)
  return data.jobs || []
}

export async function createCronJob(input: CronJobInput): Promise<CronActionResponse> {
  const res = await fetch(`${BRIDGE_BASE}/v1/cron`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(input),
  })
  return parseResponse<CronActionResponse>(res)
}

export async function updateCronJob(id: string, input: CronJobInput): Promise<CronActionResponse> {
  const res = await fetch(`${BRIDGE_BASE}/v1/cron/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: headers(),
    body: JSON.stringify(input),
  })
  return parseResponse<CronActionResponse>(res)
}

export async function deleteCronJob(id: string): Promise<CronActionResponse> {
  const res = await fetch(`${BRIDGE_BASE}/v1/cron/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: headers(),
  })
  return parseResponse<CronActionResponse>(res)
}

export async function pauseCronJob(id: string): Promise<CronActionResponse> {
  const res = await fetch(`${BRIDGE_BASE}/v1/cron/${encodeURIComponent(id)}/pause`, {
    method: 'POST',
    headers: headers(),
  })
  return parseResponse<CronActionResponse>(res)
}

export async function resumeCronJob(id: string): Promise<CronActionResponse> {
  const res = await fetch(`${BRIDGE_BASE}/v1/cron/${encodeURIComponent(id)}/resume`, {
    method: 'POST',
    headers: headers(),
  })
  return parseResponse<CronActionResponse>(res)
}

export async function runCronJob(id: string): Promise<CronActionResponse> {
  const res = await fetch(`${BRIDGE_BASE}/v1/cron/${encodeURIComponent(id)}/run`, {
    method: 'POST',
    headers: headers(),
  })
  return parseResponse<CronActionResponse>(res)
}
