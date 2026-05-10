import { type Message, type Session } from '../types'

const isTauri = typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window)
const BRIDGE_BASE = isTauri ? 'http://localhost:8643' : '/bridge'

async function bridgeFetch(path: string, options: RequestInit = {}): Promise<Response> {
  return fetch(`${BRIDGE_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  })
}

export async function loadAppSessions(): Promise<Session[]> {
  const res = await bridgeFetch('/v1/app/sessions')
  if (!res.ok) throw new Error(`Bridge sessions error ${res.status}`)
  const data = await res.json()
  return Array.isArray(data.sessions) ? data.sessions : []
}

export async function createOrUpdateAppSession(session: Session): Promise<Session> {
  const res = await bridgeFetch('/v1/app/sessions', {
    method: 'POST',
    body: JSON.stringify(session),
  })
  if (!res.ok) throw new Error(`Bridge save session error ${res.status}`)
  const data = await res.json()
  return data.session || session
}

export async function deleteAppSession(sessionId: string): Promise<void> {
  const res = await bridgeFetch(`/v1/app/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE' })
  if (!res.ok) throw new Error(`Bridge delete session error ${res.status}`)
}

export async function loadAppMessages(sessionId: string): Promise<Message[]> {
  const res = await bridgeFetch(`/v1/app/sessions/${encodeURIComponent(sessionId)}/messages`)
  if (!res.ok) throw new Error(`Bridge messages error ${res.status}`)
  const data = await res.json()
  return Array.isArray(data.messages) ? data.messages : []
}

export async function saveAppMessages(sessionId: string, messages: Message[]): Promise<void> {
  const res = await bridgeFetch(`/v1/app/sessions/${encodeURIComponent(sessionId)}/messages`, {
    method: 'POST',
    body: JSON.stringify({ messages }),
  })
  if (!res.ok) throw new Error(`Bridge save messages error ${res.status}`)
}

export interface AppRun {
  id: string
  session_id: string
  gateway_run_id?: string | null
  user_message_id: string
  assistant_message_id: string
  status: string
  model?: string
  input: string
  output?: string | null
  error?: string | null
  created_at: string
  updated_at: string
}

export async function sendAppChat(payload: { session_id: string; content: string; model?: string; audioData?: string; images?: string[] }): Promise<AppRun> {
  const res = await bridgeFetch('/v1/app/chat/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Bridge chat send error ${res.status}: ${text}`)
  }
  const data = await res.json()
  return data.run
}

export async function getAppRun(runId: string): Promise<AppRun> {
  const res = await bridgeFetch(`/v1/app/runs/${encodeURIComponent(runId)}`)
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Bridge run status error ${res.status}: ${text}`)
  }
  return res.json()
}

export async function stopAppRun(runId: string): Promise<void> {
  const res = await bridgeFetch(`/v1/app/runs/${encodeURIComponent(runId)}/stop`, { method: 'POST' })
  if (!res.ok) throw new Error(`Bridge run stop error ${res.status}`)
}

export interface RunEvent {
  id: string
  app_run_id: string
  event_type: string
  payload_json: string
  created_at: string
}

export async function getAppRunEvents(runId: string): Promise<RunEvent[]> {
  const res = await bridgeFetch(`/v1/app/runs/${encodeURIComponent(runId)}/events`)
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Bridge run events error ${res.status}: ${text}`)
  }
  const data = await res.json()
  return Array.isArray(data.events) ? data.events : []
}

export interface RecentEvent {
  id: string
  app_run_id: string
  event_type: string
  payload_json: string
  created_at: string
  session_id: string
  input: string
}

export async function fetchRecentEvents(): Promise<RecentEvent[]> {
  try {
    const res = await bridgeFetch('/v1/app/events/recent')
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data.events) ? data.events : []
  } catch { return [] }
}
