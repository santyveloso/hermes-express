// Hermes API client — connects to the local Hermes API server
// In dev mode (Vite), requests go through the /api proxy (vite.config.ts → localhost:8642)
// In Tauri production builds, it connects directly to http://localhost:8642

import { type Message, type ThinkingStep } from '../types'

export interface RunEvent {
  event: string
  run_id: string
  timestamp?: number
  delta?: string
  output?: string
  error?: string
  tool?: string
  preview?: string
  duration?: number
  text?: string
  content?: string
}

export interface RunStatus {
  run_id: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled' | 'stopping' | string
  output?: string
  error?: string
  last_event?: string
}

// Detect if we're running inside Tauri or in a browser.
// Tauri v2 only exposes __TAURI_INTERNALS__ unless withGlobalTauri is enabled.
const isTauri = typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window)
const API_BASE = isTauri ? 'http://localhost:8642' : '/api'
const API_KEY = import.meta.env.VITE_HERMES_API_KEY || ''

function authHeaders(): Record<string, string> {
  return API_KEY ? { Authorization: `Bearer ${API_KEY}` } : {}
}

export async function apiFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const url = `${API_BASE}${path}`
  return fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
      ...options.headers,
    },
  })
}

export async function healthCheck(): Promise<boolean> {
  try {
    const res = await apiFetch('/health')
    return res.ok
  } catch {
    return false
  }
}

let stepCounter = 0

function nextStepId(): string {
  return `step_${Date.now()}_${++stepCounter}`
}

/**
 * Parse a single SSE event line into its type and data.
 * SSE events come as:
 *   event: hermes.tool.progress\n
 *   data: {...}\n
 *   \n
 * Or:
 *   data: {...}\n
 *   \n
 * Or keepalive:
 *   : keepalive\n
 *   \n
 */
function parseSSELine(line: string): { eventType?: string; data?: string } | null {
  const trimmed = line.trim()
  if (!trimmed) return null
  if (trimmed.startsWith('event:')) {
    return { eventType: trimmed.slice(6).trim() }
  }
  if (trimmed.startsWith('data:')) {
    return { data: trimmed.slice(5).trim() }
  }
  // Comment lines (keepalive) — ignore
  if (trimmed.startsWith(':')) {
    return null
  }
  return null
}

export async function sendMessage(
  messages: Message[],
  onToken: (token: string) => void,
  signal?: AbortSignal,
  onStep?: (step: ThinkingStep) => void,
  model?: string,
  onReasoning?: (text: string) => void,
): Promise<string> {
  const res = await apiFetch('/v1/chat/completions', {
    method: 'POST',
    body: JSON.stringify({
      model: model || 'hermes-agent',
      messages,
      stream: true,
    }),
    signal,
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`API error ${res.status}: ${errText || res.statusText}`)
  }

  const reader = res.body?.getReader()
  if (!reader) throw new Error('No response body')

  const decoder = new TextDecoder()
  let fullContent = ''

  // SSE event buffer — accumulates lines until blank line (event boundary)
  let currentEvent: string | null = null
  let currentData: string | null = null

  // Track tool calls we've reported as "running" so we can update to "completed"
  const toolStepIds = new Map<string, string>()

  function flushEvent() {
    if (currentData === null) {
      currentEvent = null
      return
    }

    if (currentEvent === 'hermes.tool.progress') {
      // Tool progress event
      try {
        const payload = JSON.parse(currentData)
        const tool = payload.tool || ''
        const status = payload.status || ''
        const emoji = payload.emoji || '🔧'
        const label = payload.label || tool
        const toolCallId = payload.toolCallId || ''

        if (status === 'running') {
          const stepId = nextStepId()
          toolStepIds.set(toolCallId, stepId)
          onStep?.({
            id: stepId,
            type: 'tool_call',
            tool,
            emoji,
            label,
            toolCallId,
            status: 'running',
            timestamp: Date.now(),
          })
        } else if (status === 'completed') {
          const stepId = toolStepIds.get(toolCallId)
          if (stepId) {
            onStep?.({
              id: stepId + '_done',
              type: 'tool_result',
              tool,
              emoji,
              label,
              toolCallId,
              status: 'completed',
              timestamp: Date.now(),
            })
            toolStepIds.delete(toolCallId)
          }
        }
      } catch {
        // Malformed tool progress — skip
      }
    } else if (!currentEvent) {
      // Plain data event — could be a content chunk, role chunk, or finish chunk
      try {
        if (currentData === '[DONE]') {
          // Stream complete
          currentEvent = null
          currentData = null
          return
        }
        const parsed = JSON.parse(currentData)
        const delta = parsed.choices?.[0]?.delta || {}
        const content = delta.content || ''
        const reasoning = delta.reasoning_content || delta.reasoning || ''
        if (reasoning) {
          fullContent += reasoning
          onReasoning?.(reasoning)
        }
        if (content) {
          fullContent += content
          onToken(content)
        }
      } catch {
        // Skip malformed JSON
      }
    }

    currentEvent = null
    currentData = null
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      flushEvent()
      break
    }

    const chunk = decoder.decode(value, { stream: true })
    const lines = chunk.split('\n')

    for (const line of lines) {
      // Blank line = end of SSE event
      if (line.trim() === '') {
        flushEvent()
        continue
      }

      const parsed = parseSSELine(line)
      if (!parsed) continue

      if (parsed.eventType !== undefined) {
        currentEvent = parsed.eventType
      }
      if (parsed.data !== undefined) {
        currentData = parsed.data
      }
    }
  }

  return fullContent
}

export async function startRun(messages: Message[], model?: string): Promise<{ run_id: string; status: string }> {
  const cleanMessages = messages.filter((m) => !(m.role === 'assistant' && !m.content))
  const lastUserIndex = cleanMessages.map((m) => m.role).lastIndexOf('user')
  if (lastUserIndex === -1) throw new Error('No user message found')

  const input = cleanMessages[lastUserIndex].content
  const conversation_history = cleanMessages.slice(0, lastUserIndex).map((m) => ({
    role: m.role,
    content: m.content,
  }))

  const res = await apiFetch('/v1/runs', {
    method: 'POST',
    body: JSON.stringify({
      model: model || 'hermes-agent',
      input,
      conversation_history,
    }),
  })

  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Run start failed ${res.status}: ${errText || res.statusText}`)
  }
  return res.json()
}

export async function getRunStatus(runId: string): Promise<RunStatus> {
  const res = await apiFetch(`/v1/runs/${encodeURIComponent(runId)}`)
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Run status failed ${res.status}: ${errText || res.statusText}`)
  }
  return res.json()
}

export async function stopRun(runId: string): Promise<void> {
  const res = await apiFetch(`/v1/runs/${encodeURIComponent(runId)}/stop`, { method: 'POST' })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Run stop failed ${res.status}: ${errText || res.statusText}`)
  }
}

export async function streamRunEvents(
  runId: string,
  onEvent: (event: RunEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await apiFetch(`/v1/runs/${encodeURIComponent(runId)}/events`, { signal })
  if (!res.ok) {
    const errText = await res.text().catch(() => '')
    throw new Error(`Run events failed ${res.status}: ${errText || res.statusText}`)
  }

  const reader = res.body?.getReader()
  if (!reader) throw new Error('No response body')
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const chunks = buffer.split('\n\n')
    buffer = chunks.pop() || ''
    for (const chunk of chunks) {
      const dataLine = chunk.split('\n').find((line) => line.startsWith('data:'))
      if (!dataLine) continue
      try { onEvent(JSON.parse(dataLine.slice(5).trim())) } catch { /* ignore malformed events */ }
    }
  }
}

export async function getModels(): Promise<string[]> {
  try {
    const res = await apiFetch('/v1/models')
    if (!res.ok) return []
    const data = await res.json()
    return (data.data || []).map((m: any) => m.id)
  } catch {
    return []
  }
}

export async function getCapabilities(): Promise<any> {
  try {
    const res = await apiFetch('/v1/capabilities')
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}
