import { useState, useEffect, useRef, useCallback } from 'react'
import { type Task } from '../types/multiagent'
import { PRIORITY_LABELS, PRIORITY_COLORS } from '../types/multiagent'
import { useAgentsStore } from '../stores/agentsStore'
import { useTasksStore } from '../stores/tasksStore'
import { fetchTaskResult, fetchTaskRuns, type TaskResult, type TaskRun, type TaskRunEvent } from '../lib/bridge'
import { ArrowLeft, Bot, FileText, Clock, CheckCircle2, Loader2, AlertCircle, Archive, Wrench, Brain, Terminal, ChevronDown, ChevronRight, Circle, Square } from 'lucide-react'

interface Props {
  task: Task
  onClose: () => void
}

// ── Parsed event for rendering ──────────────────────────
interface ParsedEvent {
  id: string
  type: 'lifecycle' | 'tool' | 'reasoning' | 'output' | 'error' | 'fallback' | 'status'
  label: string
  detail: string
  ts: string
  collapsed?: boolean  // for reasoning
  toolName?: string
  toolStatus?: 'started' | 'completed' | 'error'
  isLive?: boolean  // output chunks that keep growing
}

// ── Human-readable activity from parsed events ────────────
function deriveActivity(feed: { events: ParsedEvent[]; status: string }): string {
  if (feed.events.length === 0) {
    if (feed.status === 'pending' || feed.status === 'queued') return 'Waiting to start...'
    if (feed.status === 'starting') return 'Starting up...'
    return 'Initializing...'
  }
  // Walk backwards through events to find the most recent meaningful one
  for (let i = feed.events.length - 1; i >= 0; i--) {
    const ev = feed.events[i]
    if (ev.type === 'tool' && ev.toolStatus === 'started' && ev.toolName) {
      return TOOL_ACTION_LABEL[ev.toolName] || `Calling ${ev.toolName}...`
    }
    if (ev.type === 'tool' && ev.toolStatus === 'completed' && ev.toolName) {
      return TOOL_ACTION_LABEL_COMPLETED[ev.toolName] || `Completed ${ev.toolName}`
    }
    if (ev.type === 'tool' && ev.toolStatus === 'error' && ev.toolName) {
      return `Error calling ${ev.toolName}`
    }
    if (ev.type === 'reasoning') return 'Thinking...'
    // Skip output/token noise — not meaningful for activity status
    if (ev.type === 'lifecycle') {
      if (ev.label === 'Completed') return 'Completed'
      if (ev.label === 'Failed' || ev.label === 'Cancelled') return `${ev.label}`
      if (ev.label === 'Started') return 'Started'
      if (ev.label === 'Starting') return 'Starting up...'
    }
  }
  // Fallback: if only output events, show "Writing response"
  const lastEv = feed.events[feed.events.length - 1]
  if (lastEv.type === 'output') return 'Writing response...'
  return 'Working...'
}

const TOOL_ACTION_LABEL: Record<string, string> = {
  read_file: 'Reading a file...',
  search_files: 'Searching codebase...',
  write_file: 'Writing a file...',
  patch: 'Editing a file...',
  terminal: 'Running a shell command...',
  web_search: 'Searching the web...',
  delegate_task: 'Delegating a subtask...',
  skill_view: 'Loading a skill...',
  skill_manage: 'Managing skills...',
  todo: 'Updating task list...',
  memory: 'Saving to memory...',
  execute_code: 'Running Python code...',
  process: 'Managing a process...',
  vision_analyze: 'Analyzing an image...',
  image_generate: 'Generating an image...',
  cronjob: 'Managing cron jobs...',
  discord: 'Checking Discord...',
  session_search: 'Searching past sessions...',
  mcp_lazyweb_lazyweb_search: 'Searching design references...',
}

const TOOL_ACTION_LABEL_COMPLETED: Record<string, string> = {
  read_file: 'Read a file',
  search_files: 'Searched codebase',
  write_file: 'Wrote a file',
  patch: 'Edited a file',
  terminal: 'Ran a shell command',
  web_search: 'Searched the web',
  delegate_task: 'Delegated a subtask',
  skill_view: 'Loaded a skill',
  skill_manage: 'Managed skills',
  todo: 'Updated task list',
  memory: 'Saved to memory',
  execute_code: 'Ran Python code',
  process: 'Managed a process',
  vision_analyze: 'Analyzed an image',
  image_generate: 'Generated an image',
  cronjob: 'Managed cron jobs',
  discord: 'Checked Discord',
  session_search: 'Searched past sessions',
}

export default function TaskDetailPanel({ task, onClose }: Props) {
  const { agents } = useAgentsStore()
  const { stopTask: storeStopTask } = useTasksStore()
  const [result, setResult] = useState<TaskResult | null>(null)
  const [agentFeeds, setAgentFeeds] = useState<{
    agentName: string; emoji: string; model?: string; status: string;
    updatedAt?: string; eventCount: number; toolCount: number;
    currentActivity: string; events: ParsedEvent[];
  }[]>([])
  const [loading, setLoading] = useState(false)
  const [expandedReasoning, setExpandedReasoning] = useState<Set<string>>(new Set())
  const pollRef = useRef<number | null>(null)
  const mountedRef = useRef(true)
  const feedEndRef = useRef<HTMLDivElement>(null)
  const feedContainerRef = useRef<HTMLDivElement>(null)
  const userScrolledAwayRef = useRef(false)

  // Auto-scroll to latest events (but not if user scrolled away)
  useEffect(() => {
    if (feedEndRef.current && !userScrolledAwayRef.current) {
      feedEndRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [agentFeeds])

  // Track manual scrolling
  const handleFeedScroll = useCallback(() => {
    const el = feedContainerRef.current
    if (!el) return
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    userScrolledAwayRef.current = distFromBottom > 100
  }, [])

  // Fetch result and agent progress
  useEffect(() => {
    mountedRef.current = true
    loadResult()
    if (task.status === 'in_progress') {
      pollActiveRuns()
    }
    return () => {
      mountedRef.current = false
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [task.id])

  const loadResult = async () => {
    setLoading(true)
    const r = await fetchTaskResult(task.id)
    if (mountedRef.current) {
      setResult(r)
      setLoading(false)
    }
  }

  const parseEvent = useCallback((ev: TaskRunEvent): ParsedEvent => {
    const etype = ev.event_type || ''
    const payload = (() => { try { return JSON.parse(ev.payload_json || '{}') } catch { return {} } })()

    // ── Lifecycle events ──
    if (etype === 'run.starting') {
      return { id: ev.id, type: 'lifecycle', label: 'Starting', detail: '', ts: ev.created_at }
    }
    if (etype === 'run.started') {
      return { id: ev.id, type: 'lifecycle', label: 'Started', detail: payload.gateway_run_id ? `Run ${payload.gateway_run_id.slice(0, 8)}...` : '', ts: ev.created_at }
    }
    if (etype === 'run.completed') {
      return { id: ev.id, type: 'lifecycle', label: 'Completed', detail: payload.output ? `${payload.output.length} chars output` : '', ts: ev.created_at }
    }
    if (etype === 'run.failed' || etype === 'run.cancelled') {
      return { id: ev.id, type: 'lifecycle', label: etype === 'run.failed' ? 'Failed' : 'Cancelled', detail: payload.error || '', ts: ev.created_at }
    }

    // ── Tool events ──
    if (etype === 'tool.started') {
      return { id: ev.id, type: 'tool', label: payload.tool || payload.name || 'tool', detail: payload.arguments ? JSON.stringify(payload.arguments).slice(0, 120) : '', ts: ev.created_at, toolName: payload.tool || payload.name, toolStatus: 'started' }
    }
    if (etype === 'tool.completed') {
      const resultStr = typeof payload.result === 'string' ? payload.result.slice(0, 200) : JSON.stringify(payload.result || '').slice(0, 200)
      return { id: ev.id, type: 'tool', label: payload.tool || payload.name || 'tool', detail: resultStr, ts: ev.created_at, toolName: payload.tool || payload.name, toolStatus: 'completed' }
    }
    if (etype === 'tool.error' || etype === 'tool.failed') {
      return { id: ev.id, type: 'tool', label: payload.tool || payload.name || 'tool', detail: payload.error || payload.message || 'Tool error', ts: ev.created_at, toolName: payload.tool || payload.name, toolStatus: 'error' }
    }
    // Generic tool call detection from event type
    if (etype.startsWith('tool.')) {
      const toolName = etype.replace('tool.', '')
      return { id: ev.id, type: 'tool', label: toolName, detail: JSON.stringify(payload).slice(0, 200), ts: ev.created_at, toolName, toolStatus: 'completed' }
    }

    // ── Reasoning / thinking ──
    if (etype === 'reasoning.available' || etype === 'reasoning' || etype === 'thinking') {
      const text = payload.text || payload.content || payload.reasoning || ''
      return { id: ev.id, type: 'reasoning', label: 'Thinking', detail: text, ts: ev.created_at, collapsed: text.length > 200 }
    }
    if (etype.includes('reasoning') || etype.includes('thinking')) {
      const text = payload.text || payload.content || payload.delta || JSON.stringify(payload)
      return { id: ev.id, type: 'reasoning', label: 'Thinking', detail: text, ts: ev.created_at, collapsed: text.length > 200 }
    }

    // ── Output deltas ──
    if (etype === 'message.delta' || etype === 'token' || etype === 'delta') {
      const text = payload.delta || payload.content || payload.text || ''
      return { id: ev.id, type: 'output', label: 'Output', detail: text, ts: ev.created_at, isLive: true }
    }
    if (etype === 'content' || etype === 'text') {
      const text = payload.content || payload.text || payload.delta || ''
      return { id: ev.id, type: 'output', label: 'Output', detail: text, ts: ev.created_at, isLive: true }
    }

    // ── Error events ──
    if (etype === 'run.error' || etype === 'error') {
      return { id: ev.id, type: 'error', label: 'Error', detail: payload.error || payload.message || 'Unknown error', ts: ev.created_at }
    }

    // ── SSE fallback ──
    if (etype === 'sse.fallback') {
      return { id: ev.id, type: 'fallback', label: 'SSE Fallback', detail: payload.error || 'Polling for updates', ts: ev.created_at }
    }

    // ── Status updates ──
    if (etype === 'run.status') {
      return { id: ev.id, type: 'status', label: 'Status', detail: `${payload.status} (${payload.output_len || 0} chars)`, ts: ev.created_at }
    }

    // ── Catch-all ──
    return { id: ev.id, type: 'output', label: etype, detail: JSON.stringify(payload).slice(0, 300), ts: ev.created_at }
  }, [])

  const profileFromRun = (run: TaskRun) => {
    const prefix = `task-exec-${task.id}-`
    if (run.session_id?.startsWith(prefix)) {
      return run.session_id.slice(prefix.length).replace(/-\d+$/, '')
    }
    return run.model || 'agent'
  }

  const displayStatus = (run: TaskRun) => {
    if (['completed', 'failed', 'cancelled'].includes(run.status)) return run.status
    const updated = new Date(run.updated_at).getTime()
    if (Number.isFinite(updated) && Date.now() - updated > 10 * 60 * 1000) return 'stale'
    if (run.status === 'queued' || run.status === 'starting') return run.status
    return 'running'
  }

  const pollActiveRuns = async () => {
    const assignedProfiles = task.assignee_profiles || (task.assignee_profile ? [task.assignee_profile] : [])

    const poll = async () => {
      if (!mountedRef.current) return
      try {
        const runs = await fetchTaskRuns(task.id)
        if (!mountedRef.current) return

        const byProfile = new Map<string, TaskRun>()
        for (const run of runs) {
          byProfile.set(profileFromRun(run), run)
        }

        const profiles = assignedProfiles.length > 0 ? assignedProfiles : runs.map(profileFromRun)
        const agentData = profiles.map(p => {
          const run = byProfile.get(p)
          const agentMeta = agents.find(a => a.profile === p)
          const runEvents = (run?.events || []) as TaskRunEvent[]
          const parsed = runEvents.map(parseEvent)
          const toolCount = parsed.filter(ev => ev.type === 'tool' && ev.toolStatus === 'started').length
          const status = run ? displayStatus(run) : 'pending'
          const currentActivity = deriveActivity({ events: parsed, status })

          return {
            agentName: agentMeta?.name || p,
            emoji: agentMeta?.persona?.emoji || '🤖',
            model: run?.model,
            status,
            updatedAt: run?.updated_at,
            eventCount: parsed.length,
            toolCount,
            currentActivity,
            events: parsed,
          }
        })
        if (mountedRef.current) setAgentFeeds(agentData)
        if (runs.some(r => ['completed', 'failed', 'cancelled'].includes(r.status))) {
          loadResult()
        }
      } catch {}
    }
    await poll()
    pollRef.current = window.setInterval(poll, 1500)
  }

  const toggleReasoning = (eventId: string) => {
    setExpandedReasoning(prev => {
      const next = new Set(prev)
      if (next.has(eventId)) next.delete(eventId)
      else next.add(eventId)
      return next
    })
  }

  const canArchive = task.status === 'done'
  const canStop = task.status === 'in_progress'

  const relativeTime = (ts: string) => {
    const secs = Math.floor((Date.now() - new Date(ts).getTime()) / 1000)
    if (secs < 5) return 'just now'
    if (secs < 60) return `${secs}s ago`
    if (secs < 3600) return `${Math.floor(secs / 60)}m ago`
    return new Date(ts).toLocaleTimeString()
  }

  return (
    <div className="fixed inset-0 z-50 flex">
      {/* Backdrop */}
      <div className="flex-1 bg-black/40" onClick={onClose} />

      {/* Panel */}
      <div className="w-[480px] max-w-[92vw] bg-[var(--bg-secondary)] border-l border-[var(--border)] shadow-2xl flex flex-col h-full animate-slide-in-right">
        {/* Header */}
        <div className="flex items-center gap-2 px-4 py-3 border-b border-[var(--border)] shrink-0">
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)]">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              {task.task_number && (
                <span className="text-[10px] font-mono text-[var(--text-muted)]">#{task.task_number}</span>
              )}
              <span className="text-[11px] font-medium text-[var(--text-primary)] truncate">{task.title}</span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <StatusBadge status={task.status} />
              <span className="text-[10px] px-1.5 py-0.5 rounded font-medium"
                style={{ backgroundColor: PRIORITY_COLORS[task.priority] + '20', color: PRIORITY_COLORS[task.priority] }}>
                {PRIORITY_LABELS[task.priority]}
              </span>
              {task.assignee_profiles?.map(p => (
                <span key={p} className="text-[10px] text-[var(--accent)]">{p}</span>
              ))}
            </div>
          </div>
        </div>

        {/* Content */}
        <div ref={feedContainerRef} onScroll={handleFeedScroll} className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Description */}
          {task.description && (
            <Section title="Description" icon={<FileText className="w-3.5 h-3.5" />}>
              <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{task.description}</p>
            </Section>
          )}

          {/* Tags */}
          {task.tags.length > 0 && (
            <Section title="Tags" icon={<FileText className="w-3.5 h-3.5" />}>
              <div className="flex flex-wrap gap-1">
                {task.tags.map(t => (
                  <span key={t} className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--bg-tertiary)] text-[var(--text-muted)]">{t}</span>
                ))}
              </div>
            </Section>
          )}

          {/* ── Agent Activity LIVE FEED (In Progress) ── */}
          {task.status === 'in_progress' && (
            <Section title="Live Progress" icon={<Bot className="w-3.5 h-3.5" />}>
              {agentFeeds.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-[var(--text-muted)] py-4">
                  <AlertCircle className="w-4 h-4" />
                  No agent runs found yet. If you just advanced this task, it can take a few seconds to start.
                </div>
              ) : (
                <div className="space-y-3">
                  {agentFeeds.map((feed, i) => {
                    // Filter out token/output noise for the visual feed
                    const visibleEvents = feed.events.filter(ev => ev.type !== 'output')
                    const hasHiddenTokens = feed.events.length > visibleEvents.length

                    return (
                    <div key={i}
                      className={`rounded-xl border p-3 transition-colors ${
                        feed.status === 'completed'
                          ? 'border-[var(--success)]/30 bg-[var(--success)]/5'
                          : feed.status === 'failed' || feed.status === 'cancelled' || feed.status === 'stale'
                          ? 'border-[var(--danger)]/30 bg-[var(--danger)]/5'
                          : feed.status === 'running'
                          ? 'border-[var(--accent)]/30 bg-[var(--accent)]/3'
                          : 'border-[var(--border)] bg-[var(--bg-primary)]/50'
                      }`}>
                      {/* Agent header */}
                      <div className="flex items-center gap-2 mb-2">
                        <span className="text-base">{feed.emoji}</span>
                        <span className="text-sm font-medium text-[var(--text-primary)] flex-1">{feed.agentName}</span>
                        {feed.status === 'running' && (
                          <span className="flex items-center gap-1 text-[10px] text-[var(--accent)]">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-40" />
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--accent)]" />
                            </span>
                            Live
                          </span>
                        )}
                        {feed.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--success)]" />}
                        {(feed.status === 'failed' || feed.status === 'cancelled' || feed.status === 'stale') && <AlertCircle className="w-3.5 h-3.5 text-[var(--danger)]" />}
                        {(feed.status === 'pending' || feed.status === 'queued' || feed.status === 'starting') && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />}
                        <span className={`text-[10px] font-medium ${
                          feed.status === 'completed' ? 'text-[var(--success)]' :
                          feed.status === 'failed' || feed.status === 'cancelled' || feed.status === 'stale' ? 'text-[var(--danger)]' :
                          feed.status === 'running' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                        }`}>{feed.status}</span>
                      </div>

                      {/* ── Activity indicator (the main thing the user sees) ── */}
                      <div className={`flex items-center gap-2 px-3 py-2 rounded-lg mb-2 ${
                        feed.status === 'running' ? 'bg-[var(--accent)]/10 border border-[var(--accent)]/20' :
                        feed.status === 'completed' ? 'bg-[var(--success)]/10 border border-[var(--success)]/20' :
                        feed.status === 'failed' || feed.status === 'cancelled' || feed.status === 'stale' ? 'bg-[var(--danger)]/10 border border-[var(--danger)]/20' :
                        'bg-[var(--bg-tertiary)] border border-[var(--border)]'
                      }`}>
                        {feed.status === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)] shrink-0" />}
                        {feed.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />}
                        {(feed.status === 'failed' || feed.status === 'cancelled' || feed.status === 'stale') && <AlertCircle className="w-3.5 h-3.5 text-[var(--danger)] shrink-0" />}
                        {(feed.status === 'pending' || feed.status === 'queued' || feed.status === 'starting') && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)] shrink-0" />}
                        <span className={`text-xs font-medium flex-1 ${
                          feed.status === 'running' ? 'text-[var(--accent)]' :
                          feed.status === 'completed' ? 'text-[var(--success)]' :
                          feed.status === 'failed' || feed.status === 'cancelled' || feed.status === 'stale' ? 'text-[var(--danger)]' :
                          'text-[var(--text-muted)]'
                        }`}>{feed.currentActivity}</span>
                        {feed.toolCount > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--accent)]/15 text-[var(--accent)] font-medium shrink-0">
                            {feed.toolCount} tool{feed.toolCount !== 1 ? 's' : ''}
                          </span>
                        )}
                      </div>

                      {/* Meta */}
                      <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)] mb-2">
                        {feed.model && <span>{feed.model}</span>}
                        <span>{feed.eventCount} events</span>
                        {feed.toolCount > 0 && <span>{feed.toolCount} tools</span>}
                        {feed.updatedAt && <span>updated {relativeTime(feed.updatedAt)}</span>}
                      </div>

                      {/* Stale warning */}
                      {feed.status === 'stale' && (
                        <p className="text-[11px] text-[var(--danger)] mb-2">
                          This run has no recent heartbeat. It may be orphaned from a previous bridge restart.
                        </p>
                      )}

                      {/* ── Event Feed (meaningful events only — no token noise) ── */}
                      {visibleEvents.length > 0 && (
                        <div className="max-h-[240px] overflow-y-auto space-y-1.5 rounded-lg bg-[var(--bg-primary)]/60 p-2" ref={i === agentFeeds.length - 1 ? feedEndRef : undefined}>
                          {visibleEvents.map((ev, j) => (
                            <EventRow key={ev.id} event={ev} isLatest={j === visibleEvents.length - 1}
                              expanded={expandedReasoning.has(ev.id)}
                              onToggle={() => toggleReasoning(ev.id)} />
                          ))}
                        </div>
                      )}

                      {/* Token count hint */}
                      {hasHiddenTokens && (
                        <div className="text-[9px] text-[var(--text-muted)] italic mt-1">
                          + {feed.eventCount - visibleEvents.length} token deltas hidden
                        </div>
                      )}

                      {/* Empty state for running with no events yet */}
                      {feed.events.length === 0 && feed.status === 'running' && (
                        <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] py-2">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          Waiting for first events...
                        </div>
                      )}
                    </div>
                  )})}
                </div>
              )}
            </Section>
          )}

          {/* Results (Done / Review) */}
          {(task.status === 'done' || task.status === 'review') && (
            <Section title={task.status === 'done' ? 'Results' : 'Review'} icon={<CheckCircle2 className="w-3.5 h-3.5" />}>
              {loading ? (
                <div className="flex items-center gap-2 text-sm text-[var(--text-muted)] py-4">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading results...
                </div>
              ) : result ? (
                <div className="space-y-3">
                  {result.summary && (
                    <div className="bg-[var(--bg-primary)] rounded-xl border border-[var(--border)] p-3">
                      <h4 className="text-[11px] font-medium text-[var(--text-muted)] mb-1">Summary</h4>
                      <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{result.summary}</p>
                    </div>
                  )}
                  {result.files_changed && result.files_changed.length > 0 && (
                    <div>
                      <h4 className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5">Files Changed</h4>
                      <div className="space-y-1">
                        {result.files_changed.map((f, i) => (
                          <div key={i} className="flex items-center gap-2 text-xs text-[var(--text-secondary)] bg-[var(--bg-primary)] rounded-lg px-3 py-1.5">
                            <span className="flex-1 font-mono">{f.path}</span>
                            {f.additions !== undefined && <span className="text-[var(--success)]">+{f.additions}</span>}
                            {f.deletions !== undefined && <span className="text-[var(--danger)]">-{f.deletions}</span>}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                  {result.changelog && (
                    <div className="bg-[var(--bg-primary)] rounded-xl border border-[var(--border)] p-3">
                      <h4 className="text-[11px] font-medium text-[var(--text-muted)] mb-1">Changelog</h4>
                      <pre className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap font-mono leading-relaxed">{result.changelog}</pre>
                    </div>
                  )}
                  {result.agent_outputs && result.agent_outputs.length > 0 && (
                    <div>
                      <h4 className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5">Agent Outputs</h4>
                      {result.agent_outputs.map((o, i) => (
                        <div key={i} className="bg-[var(--bg-primary)] rounded-xl border border-[var(--border)] p-3 mb-1.5">
                          <div className="flex items-center gap-1.5 mb-1">
                            <Bot className="w-3 h-3 text-[var(--accent)]" />
                            <span className="text-xs font-medium text-[var(--text-primary)]">{o.agent}</span>
                          </div>
                          <pre className="text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap font-mono line-clamp-4">
                            {o.output || o.error || '(no output)'}
                          </pre>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-sm text-[var(--text-muted)] py-4">No results yet.</p>
              )}
            </Section>
          )}

          {/* Dates */}
          <Section title="Timeline" icon={<Clock className="w-3.5 h-3.5" />}>
            <div className="space-y-1 text-xs text-[var(--text-secondary)]">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Created</span>
                <span>{new Date(task.created_at).toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">Updated</span>
                <span>{new Date(task.updated_at).toLocaleString()}</span>
              </div>
            </div>
          </Section>
        </div>

        {/* Footer */}
        {canStop && (
          <div className="px-4 py-3 border-t border-[var(--border)] shrink-0">
            <button
              onClick={async () => {
                const ok = await storeStopTask(task.id)
                if (ok) onClose()
              }}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--danger)]/10 border border-[var(--danger)]/30 text-[var(--danger)] text-sm font-medium hover:bg-[var(--danger)]/20 hover:border-[var(--danger)]/50 transition-colors">
              <Square className="w-3.5 h-3.5" />
              Stop Task
            </button>
          </div>
        )}
        {canArchive && (
          <div className="px-4 py-3 border-t border-[var(--border)] shrink-0">
            <button
              onClick={async () => {
                const { archiveTask } = await import('../lib/bridge')
                const ok = await archiveTask(task.id)
                if (ok) onClose()
              }}
              className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--bg-tertiary)] text-[var(--text-secondary)] text-sm hover:bg-[var(--bg-hover)] transition-colors">
              <Archive className="w-3.5 h-3.5" />
              Archive Task
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Event Row ───────────────────────────────────────────
function EventRow({ event, isLatest, expanded, onToggle }: {
  event: ParsedEvent
  isLatest: boolean
  expanded: boolean
  onToggle: () => void
}) {
  const icon = (() => {
    switch (event.type) {
      case 'lifecycle': return <Circle className="w-2.5 h-2.5 fill-current" />
      case 'tool': return <Wrench className="w-2.5 h-2.5" />
      case 'reasoning': return <Brain className="w-2.5 h-2.5" />
      case 'output': return <Terminal className="w-2.5 h-2.5" />
      case 'error': return <AlertCircle className="w-2.5 h-2.5 text-[var(--danger)]" />
      case 'fallback': return <AlertCircle className="w-2.5 h-2.5 text-yellow-500" />
      default: return <Circle className="w-2.5 h-2.5" />
    }
  })()

  const colorClass = (() => {
    switch (event.type) {
      case 'lifecycle': return 'text-[var(--text-muted)]'
      case 'tool': return event.toolStatus === 'error' ? 'text-[var(--danger)]' : 'text-[var(--accent)]'
      case 'reasoning': return 'text-purple-400'
      case 'output': return 'text-[var(--text-secondary)]'
      case 'error': return 'text-[var(--danger)]'
      case 'fallback': return 'text-yellow-500'
      default: return 'text-[var(--text-muted)]'
    }
  })()

  const bgClass = (() => {
    switch (event.type) {
      case 'tool': return 'bg-[var(--accent)]/5'
      case 'reasoning': return 'bg-purple-500/5'
      case 'error': return 'bg-[var(--danger)]/5'
      default: return ''
    }
  })()

  // For reasoning, show collapsed preview
  if (event.type === 'reasoning') {
    const isLong = event.detail.length > 200
    const displayText = isLong && !expanded ? event.detail.slice(0, 200) + '...' : event.detail
    return (
      <div className={`flex gap-1.5 text-[11px] rounded-md px-2 py-1 ${bgClass} ${isLatest ? 'ring-1 ring-[var(--accent)]/20' : ''}`}>
        <span className={`mt-0.5 shrink-0 ${colorClass}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className={`font-medium ${colorClass}`}>💭 {event.label}</span>
            {isLong && (
              <button onClick={onToggle} className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              </button>
            )}
          </div>
          <p className="text-[var(--text-muted)] whitespace-pre-wrap break-words leading-relaxed font-mono">{displayText}</p>
        </div>
        <span className="text-[9px] text-[var(--text-muted)] shrink-0 mt-0.5">{new Date(event.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
      </div>
    )
  }

  return (
    <div className={`flex gap-1.5 text-[11px] rounded-md px-2 py-1 ${bgClass} ${isLatest && event.type === 'output' ? 'ring-1 ring-[var(--accent)]/20' : ''}`}>
      <span className={`mt-0.5 shrink-0 ${colorClass}`}>{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <span className={`font-medium ${colorClass}`}>
            {event.type === 'tool' && (event.toolStatus === 'started' ? '🔧 ' : event.toolStatus === 'error' ? '❌ ' : '✅ ')}
            {event.type === 'error' && '⚠️ '}
            {event.label}
          </span>
          {event.toolStatus === 'started' && <Loader2 className="w-2.5 h-2.5 animate-spin text-[var(--accent)]" />}
        </div>
        {event.detail && (
          <p className={`whitespace-pre-wrap break-words leading-relaxed ${event.type === 'output' ? 'font-mono text-[var(--text-secondary)]' : 'text-[var(--text-muted)]'}`}>
            {event.type === 'output'
              ? event.detail.slice(0, 500) + (event.detail.length > 500 ? '...' : '')
              : event.detail}
          </p>
        )}
      </div>
      <span className="text-[9px] text-[var(--text-muted)] shrink-0 mt-0.5">{new Date(event.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
    </div>
  )
}

// ── Sub-components ────────────────────────────────────────

function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, { bg: string; text: string; label: string }> = {
    todo: { bg: 'var(--text-muted)/10', text: 'var(--text-muted)', label: 'To Do' },
    ready: { bg: 'var(--accent)/10', text: 'var(--accent)', label: 'Ready' },
    in_progress: { bg: 'var(--success)/10', text: 'var(--success)', label: 'In Progress' },
    review: { bg: '#ffd600/10', text: '#ffd600', label: 'Review' },
    done: { bg: 'var(--success)/10', text: 'var(--success)', label: 'Done' },
  }
  const s = styles[status] || styles.todo
  return (
    <span className="text-[10px] px-1.5 py-0.5 rounded-full font-medium"
      style={{ backgroundColor: s.bg, color: s.text }}>
      {s.label}
    </span>
  )
}

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-muted)] mb-2 uppercase tracking-wider">
        {icon}
        {title}
      </h3>
      {children}
    </div>
  )
}
