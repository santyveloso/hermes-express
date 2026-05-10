import { create } from 'zustand'
import { type Message, type Session, type SessionFolder, type ThinkingStep, type StreamingState, type FootnoteItem, emptyStreamingState } from '../types'
import { startRun, streamRunEvents, getRunStatus, stopRun, type RunEvent } from '../lib/api'
import { loadAppSessions, createOrUpdateAppSession, deleteAppSession, loadAppMessages, saveAppMessages, sendAppChat, getAppRun, stopAppRun, getAppRunEvents } from '../lib/appApi'
import { reviveAudioUrls, cleanupAudioUrls } from '../lib/audio-persist'
import { useSettingsStore } from './settingsStore'

const STORAGE_KEY = 'hermes-desktop-sessions'
const ACTIVE_SESSION_KEY = STORAGE_KEY + '-active'
const PENDING_MSG_KEY = STORAGE_KEY + '-pending'
const FOLDERS_KEY = STORAGE_KEY + '-folders'

function loadPersistedSessions(): Session[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function persistSessions(sessions: Session[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
  } catch { /* quota exceeded — silently ignore */ }
  void Promise.allSettled(sessions.map((session) => createOrUpdateAppSession(session)))
}


function loadPersistedFolders(): SessionFolder[] {
  try {
    const raw = localStorage.getItem(FOLDERS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function persistFolders(folders: SessionFolder[]) {
  try {
    localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders))
  } catch { /* ignore */ }
}

function loadPersistedMessages(): Record<string, Message[]> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY + '-messages')
    if (!raw) return {}
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

function persistMessages(msgs: Record<string, Message[]>) {
  try {
    localStorage.setItem(STORAGE_KEY + '-messages', JSON.stringify(msgs))
  } catch { /* ignore */ }
  void Promise.allSettled(Object.entries(msgs).map(([sessionId, messages]) => saveAppMessages(sessionId, messages)))
}

interface ChatStore {
  sessions: Session[]
  folders: SessionFolder[]
  activeSessionId: string | null
  setActiveSession: (id: string | null) => void
  addSession: () => string
  deleteSession: (id: string) => void
  renameSession: (id: string, title: string) => void
  updateSessionModel: (id: string, model: string) => void
  createFolder: (name: string) => string
  renameFolder: (id: string, name: string) => void
  deleteFolder: (id: string) => void
  toggleFolder: (id: string) => void
  moveSessionToFolder: (sessionId: string, folderId: string | null) => void

  messagesBySession: Record<string, Message[]>
  getMessages: () => Message[]
  hydrateFromBridge: () => Promise<void>
  lastEventIndex: number

  // Per-session streaming state
  streamingBySession: Record<string, StreamingState>

  send: (content: string, extra?: { audioUrl?: string; audioData?: string; images?: string[] }) => Promise<void>
  stopStreaming: (sessionId?: string) => void
  clearActiveSession: () => void
  deleteMessage: (sessionId: string, messageId: string) => void
  regenerate: (sessionId: string, messageId: string) => void
  forkConversation: (sessionId: string) => string | null
  reorderSession: (sessionId: string, targetId: string) => void

  // Search
  searchSessions: (query: string) => SessionSearchResult[]
}

export interface SessionSearchResult {
  session: Session
  matchType: 'title' | 'content'
  preview?: string
}

export const useChatStore = create<ChatStore>((set, get) => {
  // Revive audio blob URLs from persisted base64 data after page reload
  const persistentMessages = loadPersistedMessages()
  for (const msgs of Object.values(persistentMessages)) {
    reviveAudioUrls(msgs)
  }
  // Clean up blob URLs on page unload
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', cleanupAudioUrls)
  }

  const pendingRaw = (() => { try { return localStorage.getItem(PENDING_MSG_KEY) } catch { return null } })()
  let pendingOnLoad: any = null
  try { pendingOnLoad = pendingRaw ? JSON.parse(pendingRaw) : null } catch { pendingOnLoad = null }

  // Clean up genuinely orphaned empty assistant placeholders, but keep the
  // placeholder for an active durable /v1/runs request so reloads can recover it.
  for (const [sessionId, msgs] of Object.entries(persistentMessages)) {
    while (
      msgs.length > 0 &&
      msgs[msgs.length - 1].role === 'assistant' &&
      !msgs[msgs.length - 1].content &&
      !(pendingOnLoad?.sessionId === sessionId && pendingOnLoad?.assistantId === msgs[msgs.length - 1].id)
    ) {
      msgs.pop()
    }
  }
  persistMessages(persistentMessages)

  const applyRunEvent = (sessionId: string, assistantId: string, event: RunEvent) => {
    if (event.event === 'message.delta' && event.delta) {
      set((s) => {
        const existing = s.streamingBySession[sessionId]
        if (!existing) return s
        return {
          streamingBySession: {
            ...s.streamingBySession,
            [sessionId]: { ...existing, streamingContent: existing.streamingContent + event.delta },
          },
        }
      })
      return
    }

    if (event.event === 'tool.started' || event.event === 'tool.completed') {
      const step: ThinkingStep = {
        id: `step_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        type: event.event === 'tool.started' ? 'tool_call' : 'tool_result',
        tool: event.tool,
        emoji: event.event === 'tool.started' ? '🔧' : '✅',
        label: event.preview || event.tool,
        status: event.event === 'tool.started' ? 'running' : 'completed',
        timestamp: Date.now(),
      }
      set((s) => {
        const existing = s.streamingBySession[sessionId]
        if (!existing) return s
        const toolDelta = step.type === 'tool_call' ? 1 : -1
        return {
          streamingBySession: {
            ...s.streamingBySession,
            [sessionId]: {
              ...existing,
              thinkingSteps: [...existing.thinkingSteps, step],
              // Don't append tool call text to thoughtContent — only reasoning goes there
              activeToolCount: Math.max(0, (existing.activeToolCount || 0) + toolDelta),
            },
          },
        }
      })
      return
    }

    if (event.event === 'reasoning.available' && (event.text || event.content)) {
      set((s) => {
        const existing = s.streamingBySession[sessionId]
        if (!existing) return s
        const reasoningText = event.text || event.content || ''
        return {
          streamingBySession: {
            ...s.streamingBySession,
            [sessionId]: { ...existing, thoughtContent: (existing.thoughtContent || '') + reasoningText },
          },
        }
      })
    }
  }

  // ──── Footnote helpers ────

  const TOOL_EMOJI: Record<string, { emoji: string; label: string }> = {
    web_search: { emoji: '🔍', label: 'Web search' },
    read_file: { emoji: '📄', label: 'Vault read' },
    skill_view: { emoji: '🔧', label: 'Skill' },
    session_search: { emoji: '🕵️', label: 'Memory search' },
    fact_store: { emoji: '🗄️', label: 'Fact store' },
    memory: { emoji: '🧠', label: 'Memory' },
    write_file: { emoji: '✏️', label: 'Wrote' },
    skill_manage: { emoji: '🛠️', label: 'Skill' },
    cronjob: { emoji: '⏰', label: 'Cron' },
    search_files: { emoji: '🔍', label: 'File search' },
  }

  function extractVaultPath(preview: string): string | undefined {
    const m = preview.match(/path=['"]([^'"]+)['"]/)
    return m ? m[1] : undefined
  }

  function isActionToolCall(step: ThinkingStep): boolean {
    if (step.type !== 'tool_result') return false
    const t = step.tool || ''
    const l = step.label || ''
    if (t === 'memory') return /(add|replace|remove)/i.test(l)
    if (t === 'write_file') return true
    if (t === 'skill_manage') return /(create|delete)/i.test(l)
    if (t === 'cronjob') return /(create|remove)/i.test(l)
    if (t === 'fact_store') return /(add|update|remove)/i.test(l)
    return false
  }

  function isSourceToolCall(step: ThinkingStep): boolean {
    if (step.type !== 'tool_result') return false
    const t = step.tool || ''
    if (t === 'web_search' || t === 'read_file' || t === 'skill_view' ||
        t === 'session_search' || t === 'search_files') return true
    if (t === 'fact_store') return /search/i.test(step.label || '')
    if (t === 'memory') return /read/i.test(step.label || '')
    return false
  }

  function buildFootnoteItems(steps: ThinkingStep[]): FootnoteItem[] {
    const items: FootnoteItem[] = []

    // Sources — aggregate by tool type
    const sourceMap = new Map<string, number>()
    for (const step of steps) {
      if (isSourceToolCall(step)) {
        const tool = step.tool || ''
        sourceMap.set(tool, (sourceMap.get(tool) || 0) + 1)
      }
    }
    for (const [tool, count] of sourceMap) {
      const meta = TOOL_EMOJI[tool] || { emoji: '🔧', label: tool }
      const label = count > 1 ? `${meta.label} — ${count} files` : meta.label
      items.push({ type: 'source', tool, emoji: meta.emoji, label, count: count > 1 ? count : undefined })
    }

    // Actions — individual, only vault paths for write_file
    for (const step of steps) {
      if (!isActionToolCall(step)) continue
      const tool = step.tool || ''
      const meta = TOOL_EMOJI[tool] || { emoji: '🔧', label: tool }
      const preview = step.label || tool

      if (tool === 'write_file') {
        const path = extractVaultPath(preview)
        const shortLabel = path
          ? `Wrote ${path.split('/').pop() || path}`
          : meta.label
        items.push({ type: 'action', tool, emoji: meta.emoji, label: shortLabel, path })
      } else {
        items.push({ type: 'action', tool, emoji: meta.emoji, label: preview })
      }
    }

    return items
  }

  // ──── Streaming helpers ────

  const finishRun = (sessionId: string, assistantId: string, content: string, error?: string) => {
    try { localStorage.removeItem(PENDING_MSG_KEY) } catch {}
    set((s) => {
      const msgs = s.messagesBySession[sessionId] || []
      const ss = s.streamingBySession[sessionId]
      const finalContent = error ? `Error: ${error}` : (content || ss?.streamingContent || '...')
      const thoughtContent = ss?.thoughtContent || undefined
      const toolCallCount = ss?.thinkingSteps?.filter(step => step.type === 'tool_result').length || undefined
      const footnoteItems = ss?.thinkingSteps ? buildFootnoteItems(ss.thinkingSteps) : undefined
      const updatedMessages = msgs.map((m) =>
        m.id === assistantId && m.role === 'assistant'
          ? { ...m, content: finalContent, thought: thoughtContent, toolCallCount, footnoteItems }
          : m
      )
      const newMessages = { ...s.messagesBySession, [sessionId]: updatedMessages }
      persistMessages(newMessages)
      const firstUserMsg = updatedMessages.find((m) => m.role === 'user')
      const titleUpdate = firstUserMsg && updatedMessages.length <= 2
        ? s.sessions.map((sess) => sess.id === sessionId ? { ...sess, title: firstUserMsg.content.slice(0, 60) + (firstUserMsg.content.length > 60 ? '...' : ''), updated_at: new Date().toISOString() } : sess)
        : null
      if (titleUpdate) persistSessions(titleUpdate)
      return {
        messagesBySession: newMessages,
        sessions: titleUpdate || s.sessions,
        streamingBySession: { ...s.streamingBySession, [sessionId]: emptyStreamingState() },
      }
    })
  }

  const pollRunUntilDone = async (sessionId: string, assistantId: string, runId: string) => {
    while (true) {
      const status = await getRunStatus(runId)
      if (status.status === 'completed') return finishRun(sessionId, assistantId, status.output || '')
      if (status.status === 'failed' || status.status === 'cancelled') return finishRun(sessionId, assistantId, '', status.error || status.status)
      await new Promise(resolve => setTimeout(resolve, 1500))
    }
  }

  const attachRun = async (sessionId: string, assistantId: string, runId: string, abortController: AbortController) => {
    try {
      await streamRunEvents(runId, (event) => {
        applyRunEvent(sessionId, assistantId, event)
        if (event.event === 'run.completed') finishRun(sessionId, assistantId, event.output || '')
        if (event.event === 'run.failed' || event.event === 'run.cancelled') finishRun(sessionId, assistantId, '', event.error || event.event)
      }, abortController.signal)
      const status = await getRunStatus(runId)
      if (status.status === 'completed') finishRun(sessionId, assistantId, status.output || '')
      else if (status.status === 'failed' || status.status === 'cancelled') finishRun(sessionId, assistantId, '', status.error || status.status)
    } catch (err: any) {
      if (err?.name === 'AbortError') return
      // If the SSE stream was lost (reload/network), polling still recovers the final answer.
      try { await pollRunUntilDone(sessionId, assistantId, runId) }
      catch (pollErr: any) { finishRun(sessionId, assistantId, '', pollErr?.message || String(pollErr)) }
    }
  }

  // Resume a durable bridge-owned run after reload without re-sending the user message.
  if (pendingOnLoad?.appRunId && pendingOnLoad?.sessionId && pendingOnLoad?.assistantId) {
    setTimeout(async () => {
      const abortController = new AbortController()
      set((s) => ({
        streamingBySession: {
          ...s.streamingBySession,
          [pendingOnLoad.sessionId]: {
            ...emptyStreamingState(),
            isStreaming: true,
            abortController,
            streamingAssistantId: pendingOnLoad.assistantId,
          },
        },
      }))
      try {
        while (!abortController.signal.aborted) {
          const [status, messages, events] = await Promise.all([
            getAppRun(pendingOnLoad.appRunId),
            loadAppMessages(pendingOnLoad.sessionId),
            getAppRunEvents(pendingOnLoad.appRunId),
          ])
          const assistantId = pendingOnLoad.assistantId
          const lastIndex = get().lastEventIndex || 0
          const newEvents = (events).slice(lastIndex)
          for (const bridgeEvt of newEvents) {
            let parsed: any
            try { parsed = JSON.parse(bridgeEvt.payload_json) } catch { continue }
            const runEvent: any = { event: bridgeEvt.event_type.replace(/^run\./, ''), ...parsed }
            if (!runEvent.event) runEvent.event = bridgeEvt.event_type
            applyRunEvent(pendingOnLoad.sessionId, assistantId, runEvent)
          }
          // Compute dynamic status message
          const ss = get().streamingBySession[pendingOnLoad.sessionId]
          let statusMessage = ''
          if (['completed', 'failed', 'cancelled'].includes(status.status)) {
            statusMessage = ''
          } else if (ss?.activeToolCount && ss.activeToolCount > 0) {
            const runningTools = ss.thinkingSteps?.filter(s => s.type === 'tool_call' && s.status === 'running')
            if (runningTools?.length) {
              statusMessage = `Running ${runningTools[0].label || runningTools[0].tool}...`
            } else {
              statusMessage = 'Gathering information...'
            }
          } else if (ss?.streamingContent) {
            statusMessage = ''
          } else if (ss?.thoughtContent) {
            statusMessage = 'Thinking through your request...'
          } else {
            const statusMessages = ['Thinking on how to help...', 'Processing your request...', 'Analyzing your question...', 'Gathering information...', 'Working on it...']
            statusMessage = statusMessages[Math.floor(Date.now() / 2500) % statusMessages.length]
          }
          set((s) => ({
            lastEventIndex: events.length,
            messagesBySession: { ...s.messagesBySession, [pendingOnLoad.sessionId]: messages },
            streamingBySession: {
              ...s.streamingBySession,
              [pendingOnLoad.sessionId]: {
                ...(s.streamingBySession[pendingOnLoad.sessionId] || emptyStreamingState()),
                isStreaming: !['completed', 'failed', 'cancelled'].includes(status.status),
                abortController,
                streamingAssistantId: assistantId,
                streamingContent: status.output || ss?.streamingContent || '',
                statusMessage: statusMessage || ss?.statusMessage || '',
              },
            },
          }))
          if (['completed', 'failed', 'cancelled'].includes(status.status)) {
            try { localStorage.removeItem(PENDING_MSG_KEY) } catch {}
            set((s) => ({ streamingBySession: { ...s.streamingBySession, [pendingOnLoad.sessionId]: emptyStreamingState() } }))
            return
          }
          await new Promise(resolve => setTimeout(resolve, 800))
        }
      } catch {
        set((s) => ({ streamingBySession: { ...s.streamingBySession, [pendingOnLoad.sessionId]: emptyStreamingState() } }))
      }
    }, 250)
  } else if (pendingOnLoad?.runId && pendingOnLoad?.sessionId && pendingOnLoad?.assistantId) {
    setTimeout(() => {
      const abortController = new AbortController()
      set((s) => ({
        streamingBySession: {
          ...s.streamingBySession,
          [pendingOnLoad.sessionId]: {
            ...emptyStreamingState(),
            isStreaming: true,
            abortController,
            streamingAssistantId: pendingOnLoad.assistantId,
          },
        },
      }))
      attachRun(pendingOnLoad.sessionId, pendingOnLoad.assistantId, pendingOnLoad.runId, abortController)
    }, 250)
  }

  return {
  sessions: loadPersistedSessions(),
  folders: loadPersistedFolders(),
  activeSessionId: (() => { try { return localStorage.getItem(ACTIVE_SESSION_KEY) } catch { return null } })(),
  messagesBySession: persistentMessages,
  streamingBySession: {},
  lastEventIndex: 0,

  setActiveSession: (id) => {
    set({ activeSessionId: id })
    try { localStorage.setItem(ACTIVE_SESSION_KEY, id || '') } catch {}
  },

  addSession: () => {
    const id = `session_${Date.now()}`
    const defaultModel = useSettingsStore.getState().settings.model || 'hermes-agent'
    const session: Session = {
      id,
      title: `Chat ${new Date().toLocaleTimeString()}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      model: defaultModel,
    }
    set((s) => {
      const newSessions = [session, ...s.sessions]
      persistSessions(newSessions)
      const newMessages = { ...s.messagesBySession, [id]: [] }
      persistMessages(newMessages)
      try { localStorage.setItem(ACTIVE_SESSION_KEY, id) } catch {}
      return {
        sessions: newSessions,
        activeSessionId: id,
        messagesBySession: newMessages,
      }
    })
    return id
  },

  deleteSession: (id) => {
    void deleteAppSession(id)
    set((s) => {
      const newSessions = s.sessions.filter((sess) => sess.id !== id)
      persistSessions(newSessions)
      const { [id]: _, ...newMessages } = s.messagesBySession
      persistMessages(newMessages)
      const wasActive = s.activeSessionId === id
      if (wasActive) try { localStorage.removeItem(ACTIVE_SESSION_KEY) } catch {}
      // Clean up streaming state
      const { [id]: _streaming, ...restStreaming } = s.streamingBySession
      return {
        sessions: newSessions,
        messagesBySession: newMessages,
        streamingBySession: restStreaming,
        activeSessionId: wasActive ? null : s.activeSessionId,
      }
    })
  },

  renameSession: (id, title) => {
    set((s) => {
      const newSessions = s.sessions.map((sess) =>
        sess.id === id ? { ...sess, title, updated_at: new Date().toISOString() } : sess
      )
      persistSessions(newSessions)
      return { sessions: newSessions }
    })
  },

  updateSessionModel: (id, model) => {
    set((s) => {
      const newSessions = s.sessions.map((sess) =>
        sess.id === id ? { ...sess, model, updated_at: new Date().toISOString() } : sess
      )
      persistSessions(newSessions)
      return { sessions: newSessions }
    })
  },


  createFolder: (name) => {
    const folder: SessionFolder = { id: `folder_${Date.now()}`, name, created_at: new Date().toISOString(), collapsed: false }
    set((s) => {
      const folders = [...s.folders, folder]
      persistFolders(folders)
      return { folders }
    })
    return folder.id
  },

  renameFolder: (id, name) => {
    set((s) => {
      const folders = s.folders.map(f => f.id === id ? { ...f, name } : f)
      persistFolders(folders)
      return { folders }
    })
  },

  deleteFolder: (id) => {
    set((s) => {
      const folders = s.folders.filter(f => f.id !== id)
      const sessions = s.sessions.map(sess => sess.folderId === id ? { ...sess, folderId: null, updated_at: new Date().toISOString() } : sess)
      persistFolders(folders)
      persistSessions(sessions)
      return { folders, sessions }
    })
  },

  toggleFolder: (id) => {
    set((s) => {
      const folders = s.folders.map(f => f.id === id ? { ...f, collapsed: !f.collapsed } : f)
      persistFolders(folders)
      return { folders }
    })
  },

  moveSessionToFolder: (sessionId, folderId) => {
    set((s) => {
      const sessions = s.sessions.map(sess => sess.id === sessionId ? { ...sess, folderId, updated_at: new Date().toISOString() } : sess)
      persistSessions(sessions)
      return { sessions }
    })
  },

  getMessages: () => {
    const { activeSessionId, messagesBySession } = get()
    return activeSessionId ? messagesBySession[activeSessionId] || [] : []
  },

  hydrateFromBridge: async () => {
    try {
      const bridgeSessions = await loadAppSessions()
      if (!bridgeSessions.length) return
      // Merge folderId — localStorage is the authority for folder assignments,
      // bridge may have stale data. LocalStorage takes precedence over bridge.
      const localSessions = loadPersistedSessions()
      const folderMap = new Map(localSessions.filter(s => s.folderId).map(s => [s.id, s.folderId]))
      const sessions = bridgeSessions.map(s => ({
        ...s,
        folderId: folderMap.get(s.id) ?? s.folderId ?? null,
      }))
      const entries = await Promise.all(sessions.map(async (session) => [session.id, await loadAppMessages(session.id)] as const))
      const messagesBySession = Object.fromEntries(entries)
      for (const msgs of Object.values(messagesBySession)) reviveAudioUrls(msgs)
      set((s) => ({
        sessions,
        messagesBySession,
        activeSessionId: s.activeSessionId && sessions.some(sess => sess.id === s.activeSessionId) ? s.activeSessionId : sessions[0]?.id || null,
      }))
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions))
        localStorage.setItem(STORAGE_KEY + '-messages', JSON.stringify(messagesBySession))
      } catch {}
    } catch {
      // Bridge may be down during early dev startup; localStorage remains the fallback cache.
    }
  },

  // No longer have addMessage publicly — it's used internally in send()
  // Needed for initial user msg though. Let's keep it internal via closure.

  send: async (content, extra) => {
    const state = get()
    let sessionId = state.activeSessionId

    if (!sessionId) {
      sessionId = state.addSession()
    }

    const session = get().sessions.find(s => s.id === sessionId)
    const model = session?.model || 'hermes-agent'

    const abortController = new AbortController()
    set((s) => ({
      streamingBySession: {
        ...s.streamingBySession,
        [sessionId!]: {
          ...emptyStreamingState(),
          isStreaming: true,
          abortController,
        },
      },
    }))

    try {
      const run = await sendAppChat({ session_id: sessionId, content, model, audioData: extra?.audioData, images: extra?.images })
      try {
        localStorage.setItem(PENDING_MSG_KEY, JSON.stringify({
          sessionId,
          assistantId: run.assistant_message_id,
          appRunId: run.id,
          content,
          audioData: extra?.audioData,
          images: extra?.images,
          time: Date.now(),
        }))
      } catch {}

      set((s) => ({
        streamingBySession: {
          ...s.streamingBySession,
          [sessionId!]: {
            ...(s.streamingBySession[sessionId!] || emptyStreamingState()),
            isStreaming: true,
            abortController,
            streamingAssistantId: run.assistant_message_id,
          },
        },
      }))

      while (!abortController.signal.aborted) {
        const [status, messages, events] = await Promise.all([
          getAppRun(run.id),
          loadAppMessages(sessionId),
          getAppRunEvents(run.id),
        ])
        reviveAudioUrls(messages)
        let lastIndex = get().lastEventIndex || 0
        // Process new events
        const newEvents = events.slice(lastIndex)
        const assistantId = run.assistant_message_id
        for (const bridgeEvt of newEvents) {
          let parsed: any
          try { parsed = JSON.parse(bridgeEvt.payload_json) } catch { continue }
          // Feed all gateway-like events into applyRunEvent
          const runEvent: any = { event: bridgeEvt.event_type.replace(/^run\./, ''), ...parsed }
          if (!runEvent.event) runEvent.event = bridgeEvt.event_type
          applyRunEvent(sessionId, assistantId, runEvent)
          if (runEvent.event === 'run.completed') break
          if (runEvent.event === 'run.failed' || runEvent.event === 'run.cancelled') break
        }
        lastIndex = events.length

        // Compute dynamic status message
        const ss = get().streamingBySession[sessionId!]
        let statusMessage = ''
        if (['completed', 'failed', 'cancelled'].includes(status.status)) {
          statusMessage = ''
        } else if (ss?.activeToolCount && ss.activeToolCount > 0) {
          const runningTools = ss.thinkingSteps?.filter(s => s.type === 'tool_call' && s.status === 'running')
          if (runningTools?.length) {
            statusMessage = `Running ${runningTools[0].label || runningTools[0].tool}...`
          } else {
            statusMessage = 'Gathering information...'
          }
        } else if (ss?.streamingContent) {
          statusMessage = ''
        } else if (ss?.thoughtContent) {
          statusMessage = 'Thinking through your request...'
        } else {
          const statusMessages = [
            'Thinking on how to help...',
            'Processing your request...',
            'Analyzing your question...',
            'Gathering information...',
            'Working on it...',
          ]
          statusMessage = statusMessages[Math.floor(Date.now() / 2500) % statusMessages.length]
        }

        set((s) => ({
          lastEventIndex: lastIndex,
          messagesBySession: { ...s.messagesBySession, [sessionId!]: messages },
          streamingBySession: {
            ...s.streamingBySession,
            [sessionId!]: {
              ...(s.streamingBySession[sessionId!] || emptyStreamingState()),
              isStreaming: !['completed', 'failed', 'cancelled'].includes(status.status),
              abortController,
              streamingAssistantId: run.assistant_message_id,
              streamingContent: status.output || ss?.streamingContent || '',
              statusMessage: statusMessage || ss?.statusMessage || '',
            },
          },
        }))
        try {
          localStorage.setItem(STORAGE_KEY + '-messages', JSON.stringify({ ...get().messagesBySession, [sessionId]: messages }))
        } catch {}
        if (['completed', 'failed', 'cancelled'].includes(status.status)) {
          try { localStorage.removeItem(PENDING_MSG_KEY) } catch {}
          set((s) => ({ streamingBySession: { ...s.streamingBySession, [sessionId!]: emptyStreamingState() } }))
          return
        }
        await new Promise(resolve => setTimeout(resolve, 800))
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return
      const assistantId = `stream_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      const previousMessages = get().messagesBySession[sessionId] || []
      const updated: Message[] = [
        ...previousMessages,
        { role: 'user', content, id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`, audioUrl: extra?.audioUrl, audioData: extra?.audioData, images: extra?.images, created_at: new Date().toISOString() },
        { role: 'assistant', content: `Error: ${err?.message || String(err)}`, id: assistantId, created_at: new Date().toISOString() },
      ]
      const newMessages = { ...get().messagesBySession, [sessionId]: updated }
      persistMessages(newMessages)
      set((s) => ({ messagesBySession: newMessages, streamingBySession: { ...s.streamingBySession, [sessionId!]: emptyStreamingState() } }))
    }
  },

  stopStreaming: (sessionId?: string) => {
    const id = sessionId || get().activeSessionId
    if (!id) return
    const state = get().streamingBySession[id]
    state?.abortController?.abort()
    try {
      const pendingRaw = localStorage.getItem(PENDING_MSG_KEY)
      const pending = pendingRaw ? JSON.parse(pendingRaw) : null
      if (pending?.sessionId === id && pending?.appRunId) void stopAppRun(pending.appRunId)
      else if (pending?.sessionId === id && pending?.runId) void stopRun(pending.runId)
      if (pending?.sessionId === id) localStorage.removeItem(PENDING_MSG_KEY)
    } catch {}
    set((s) => ({ streamingBySession: { ...s.streamingBySession, [id]: emptyStreamingState() } }))
  },

  clearActiveSession: () => {
    set({ activeSessionId: null })
  },

  deleteMessage: (sessionId, messageId) => {
    set((s) => {
      const msgs = (s.messagesBySession[sessionId] || []).filter(m => m.id !== messageId)
      const newMessages = { ...s.messagesBySession, [sessionId]: msgs }
      persistMessages(newMessages)
      return { messagesBySession: newMessages }
    })
  },

  regenerate: (sessionId, messageId) => {
    const msgs = get().messagesBySession[sessionId] || []
    const assistantIndex = msgs.findIndex(m => m.id === messageId)
    if (assistantIndex === -1) return

    // Find the last user message that precedes this assistant message
    let userIndex = -1
    for (let i = assistantIndex - 1; i >= 0; i--) {
      if (msgs[i].role === 'user') {
        userIndex = i
        break
      }
    }
    if (userIndex === -1) return

    const userMsg = msgs[userIndex]
    if (!userMsg.content.trim()) return

    // Set active session
    set({ activeSessionId: sessionId })
    try { localStorage.setItem(ACTIVE_SESSION_KEY, sessionId) } catch {}

    // Remove all messages from the user message onwards (user + assistant response)
    const kept = msgs.slice(0, userIndex)
    const newMessages = { ...get().messagesBySession, [sessionId]: kept }
    persistMessages(newMessages)
    set({ messagesBySession: newMessages })

    // Re-send the user message
    setTimeout(() => get().send(userMsg.content, { audioUrl: userMsg.audioUrl, audioData: userMsg.audioData }), 50)
  },

  forkConversation: (sessionId) => {
    const { sessions, messagesBySession } = get()
    const source = sessions.find(s => s.id === sessionId)
    if (!source) return null
    const msgs = messagesBySession[sessionId] || []
    const newId = `fork-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const newSession: Session = {
      id: newId,
      title: `${source.title} (fork)`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      model: source.model,
    }
    const clonedMessages: Message[] = msgs.map(m => ({
      ...m,
      id: `${newId}-${Math.random().toString(36).slice(2, 8)}`,
    }))
    const newMessages = { ...messagesBySession, [newId]: clonedMessages }
    persistMessages(newMessages)
    set((s) => ({
      sessions: [...s.sessions, newSession],
      messagesBySession: newMessages,
      activeSessionId: newId,
    }))
    try { localStorage.setItem(ACTIVE_SESSION_KEY, newId) } catch {}
    return newId
  },

  reorderSession: (sessionId, targetId) => {
    const { sessions } = get()
    const sourceIdx = sessions.findIndex(s => s.id === sessionId)
    const targetIdx = sessions.findIndex(s => s.id === targetId)
    if (sourceIdx === -1 || targetIdx === -1) return

    // Move the session to the target position
    const newSessions = [...sessions]
    const [moved] = newSessions.splice(sourceIdx, 1)
    newSessions.splice(targetIdx, 0, moved)
    persistSessions(newSessions)
    set({ sessions: newSessions })
  },

  searchSessions: (query) => {
    const { sessions, messagesBySession } = get()
    if (!query.trim()) return sessions.map(s => ({ session: s, matchType: 'title' as const }))
    const q = query.toLowerCase()
    const results: SessionSearchResult[] = []

    for (const session of sessions) {
      if (session.title.toLowerCase().includes(q)) {
        results.push({ session, matchType: 'title' })
        continue
      }
      const msgs = messagesBySession[session.id] || []
      for (const msg of msgs) {
        if (msg.content.toLowerCase().includes(q)) {
          const preview = msg.content.slice(0, 100) + (msg.content.length > 100 ? '...' : '')
          results.push({ session, matchType: 'content', preview })
          break
        }
      }
    }
    return results
  },
}
})
