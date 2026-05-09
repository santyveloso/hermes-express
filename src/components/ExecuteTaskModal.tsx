import { useState, useEffect, useRef, useCallback } from 'react'
import { type Task, type AgentInstance } from '../types/multiagent'
import { useAgentsStore } from '../stores/agentsStore'
import { useNotificationStore } from '../stores/notificationStore'
import { sendAppChat, getAppRunEvents, type AppRun, type RunEvent } from '../lib/appApi'
import { X, Play, Square, CheckCircle2, Loader2, AlertCircle, Bot, Sparkles } from 'lucide-react'

const API_BASE = typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window) ? 'http://localhost:8643' : '/bridge'

interface AgentRun {
  agentProfile: string
  agentName: string
  emoji: string
  model: string
  run: AppRun | null
  events: RunEvent[]
  status: 'pending' | 'queued' | 'running' | 'completed' | 'error'
  output: string
  error?: string
}

interface Props {
  task: Task
  onClose: () => void
}

export default function ExecuteTaskModal({ task, onClose }: Props) {
  const { agents } = useAgentsStore()
  const addNotification = useNotificationStore(s => s.addNotification)
  const [phase, setPhase] = useState<'config' | 'running' | 'done'>('config')
  const [selectedAgents, setSelectedAgents] = useState<string[]>(
    task.assignee_profiles || (task.assignee_profile ? [task.assignee_profile] : [])
  )
  const [agentRuns, setAgentRuns] = useState<AgentRun[]>([])
  const pollingRef = useRef<number[]>([])
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      pollingRef.current.forEach(id => clearInterval(id))
    }
  }, [])

  const availableAgents = agents.filter(a => a.status !== 'stopped' && a.status !== 'error')

  const toggleAgent = (profile: string) => {
    setSelectedAgents(prev =>
      prev.includes(profile) ? prev.filter(p => p !== profile) : [...prev, profile]
    )
  }

  const prompt = task.description
    ? `Task: ${task.title}\n\nDescription: ${task.description}\n\nWork on this task and report back when done.`
    : `Task: ${task.title}\n\nWork on this task and report back when done.`

  const startExecution = async () => {
    if (selectedAgents.length === 0) return

    setPhase('running')

    // Initialize agent runs
    const selectedAgentData = availableAgents.filter(a => selectedAgents.includes(a.profile))
    const runs: AgentRun[] = selectedAgentData.map(a => ({
      agentProfile: a.profile,
      agentName: a.name,
      emoji: a.persona?.emoji || '🤖',
      model: a.model,
      run: null,
      events: [],
      status: 'pending' as const,
      output: '',
    }))
    setAgentRuns(runs)

    // Start all agents via background execute endpoint (no visible chat sessions)
    const results = await Promise.allSettled(
      selectedAgentData.map(async (agent, idx) => {
        try {
          const res = await fetch(`${API_BASE}/v1/tasks/execute`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              task_id: task.id,
              profiles: [agent.profile],
              prompt,
              model_override: agent.model,
            }),
          })
          const data = await res.json()
          const runId = data?.runs?.[0]?.run_id
          if (!mountedRef.current) return

          if (runId) {
            setAgentRuns(prev => {
              const next = [...prev]
              next[idx] = { ...next[idx], status: 'queued', run: { id: runId } as any }
              return next
            })

            // Start polling for events
            const pollId = window.setInterval(async () => {
              if (!mountedRef.current) { clearInterval(pollId); return }
              try {
                const events = await getAppRunEvents(runId)
                if (!mountedRef.current) return

                let output = ''
                let finalStatus: 'running' | 'completed' | 'error' = 'running'
                for (const ev of events) {
                  const etype = ev.event_type
                  let payload: any = {}
                  try { payload = JSON.parse(ev.payload_json || '{}') } catch {}
                  if (etype === 'token' || etype === 'content' || etype === 'delta') {
                    output += payload.content || payload.delta || ''
                  } else if (etype === 'error') {
                    finalStatus = 'error'
                    if (payload.message) output = payload.message
                  } else if (etype === 'complete' || etype === 'done' || etype === 'run.completed') {
                    finalStatus = 'completed'
                    if (payload.output) output = payload.output
                  }
                }

                setAgentRuns(prev => {
                  const next = [...prev]
                  if (next[idx]) {
                    next[idx] = { ...next[idx], events, status: finalStatus === 'running' ? 'running' : finalStatus, output }
                  }
                  return next
                })

                if (finalStatus === 'completed' || finalStatus === 'error') {
                  clearInterval(pollId)
                  checkAllComplete()
                }
              } catch { clearInterval(pollId) }
            }, 1000)
            pollingRef.current.push(pollId)
          } else {
            setAgentRuns(prev => {
              const next = [...prev]
              next[idx] = { ...next[idx], status: 'error', error: 'No run_id from server' }
              return next
            })
          }
        } catch (err: any) {
          if (!mountedRef.current) return
          setAgentRuns(prev => {
            const next = [...prev]
            next[idx] = { ...next[idx], status: 'error', error: err.message || 'Failed to start' }
            return next
          })
        }
      })
    )

    checkAllComplete()
  }

  const checkAllComplete = useCallback(() => {
    setAgentRuns(prev => {
      const allDone = prev.length > 0 && prev.every(r => r.status === 'completed' || r.status === 'error')
      if (allDone) {
        // Clear polling
        pollingRef.current.forEach(id => clearInterval(id))
        pollingRef.current = []

        // Fire notification
        setTimeout(() => {
          const successCount = prev.filter(r => r.status === 'completed').length
          const errorCount = prev.filter(r => r.status === 'error').length
          addNotification({
            title: `Task Complete: ${task.title}`,
            message: `${successCount} agent(s) succeeded, ${errorCount} failed`,
            type: errorCount > 0 ? 'warning' : 'success',
          })
        }, 100)

        // Delay transition to 'done' so user sees final state
        setTimeout(() => {
          if (mountedRef.current) setPhase('done')
        }, 1500)
      }
      return prev
    })
  }, [task.title, addNotification])

  const stopAll = () => {
    pollingRef.current.forEach(id => clearInterval(id))
    pollingRef.current = []
    setPhase('done')
  }

  // ── Render Phase: Config ──────────────────────────────────
  if (phase === 'config') {
    return (
      <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
        <div className="bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border)] p-5 w-[500px] max-h-[80vh] shadow-2xl flex flex-col"
          onClick={(e) => e.stopPropagation()}>
          {/* Header */}
          <div className="flex items-center justify-between mb-4 shrink-0">
            <h3 className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
              <Play className="w-4 h-4 text-[var(--success)]" />
              Execute Task
            </h3>
            <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)]">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Task info */}
          <div className="bg-[var(--bg-primary)] rounded-xl border border-[var(--border)] p-3 mb-4 shrink-0">
            <h4 className="text-sm font-medium text-[var(--text-primary)] mb-1">{task.title}</h4>
            {task.description && (
              <p className="text-xs text-[var(--text-muted)] line-clamp-3">{task.description}</p>
            )}
          </div>

          {/* Agent selection — Tag chips */}
          <div className="flex-1 min-h-0 overflow-y-auto mb-4">
            <div className="flex items-center justify-between mb-2">
              <label className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1">
                <Bot className="w-3 h-3" /> Select Agents
              </label>
              <span className="text-[10px] text-[var(--text-muted)]">
                {selectedAgents.length}/{availableAgents.length} selected
              </span>
            </div>
            {availableAgents.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] text-center py-6">
                No agents available — add agents in the Agent Pool first
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {availableAgents.map((a) => {
                  const isSelected = selectedAgents.includes(a.profile)
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleAgent(a.profile)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent)]/15 border-[var(--accent)]/40 text-[var(--accent)]'
                          : 'bg-[var(--bg-primary)] border-[var(--border)] text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="text-sm leading-none">{a.persona?.emoji || '🤖'}</span>
                      <span>{a.name}</span>
                      <span className={`text-[9px] ml-1 px-1.5 rounded-full ${
                        a.status === 'idle'
                          ? 'bg-[var(--success)]/10 text-[var(--success)]'
                          : a.status === 'busy'
                          ? 'bg-[var(--accent)]/10 text-[var(--accent)]'
                          : 'bg-[var(--text-muted)]/10 text-[var(--text-muted)]'
                      }`}>{a.status}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex gap-2 pt-2 border-t border-[var(--border)] shrink-0">
            <button onClick={startExecution} disabled={selectedAgents.length === 0}
              className="flex-1 px-4 py-2 rounded-lg bg-[var(--success)] text-white text-sm font-medium hover:opacity-90 disabled:opacity-40 transition-all flex items-center justify-center gap-1.5">
              <Play className="w-3.5 h-3.5" />
              Run with {selectedAgents.length} agent{selectedAgents.length !== 1 ? 's' : ''}
            </button>
            <button onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[var(--bg-tertiary)] text-[var(--text-secondary)] text-sm hover:bg-[var(--bg-hover)] transition-colors">
              Cancel
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ── Render Phase: Running / Done ──────────────────────────
  const allSuccess = agentRuns.length > 0 && agentRuns.every(r => r.status === 'completed')
  const anyRunning = agentRuns.some(r => r.status === 'pending' || r.status === 'queued' || r.status === 'running')

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border)] p-5 w-[560px] max-h-[80vh] shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between mb-4 shrink-0">
          <h3 className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
            {phase === 'done' ? (
              allSuccess
                ? <><CheckCircle2 className="w-4 h-4 text-[var(--success)]" /> Task Complete</>
                : <><AlertCircle className="w-4 h-4 text-[var(--danger)]" /> Task Finished</>
            ) : (
              <><Sparkles className="w-4 h-4 text-[var(--accent)] animate-pulse" /> Running Task...</>
            )}
          </h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Task title */}
        <div className="text-xs text-[var(--text-muted)] mb-3 shrink-0 truncate">
          {task.title}
        </div>

        {/* Agent progress cards */}
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 mb-3">
          {agentRuns.length === 0 ? (
            <div className="flex items-center justify-center py-10 text-sm text-[var(--text-muted)]">
              Preparing...
            </div>
          ) : (
            agentRuns.map((run, idx) => (
              <div key={idx}
                className={`rounded-xl border p-3 transition-colors ${
                  run.status === 'completed'
                    ? 'border-[var(--success)]/30 bg-[var(--success)]/5'
                    : run.status === 'error'
                    ? 'border-[var(--danger)]/30 bg-[var(--danger)]/5'
                    : run.status === 'running'
                    ? 'border-[var(--accent)]/30 bg-[var(--accent)]/3'
                    : 'border-[var(--border)] bg-[var(--bg-primary)]/50'
                }`}>
                {/* Agent header */}
                <div className="flex items-center gap-2 mb-1.5">
                  <span className="text-base">{run.emoji}</span>
                  <span className="text-sm font-medium text-[var(--text-primary)] flex-1">{run.agentName}</span>
                  {run.status === 'pending' && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />}
                  {run.status === 'queued' && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />}
                  {run.status === 'running' && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)]" />}
                  {run.status === 'completed' && <CheckCircle2 className="w-3.5 h-3.5 text-[var(--success)]" />}
                  {run.status === 'error' && <AlertCircle className="w-3.5 h-3.5 text-[var(--danger)]" />}
                  <span className={`text-[10px] font-medium ${
                    run.status === 'completed' ? 'text-[var(--success)]' :
                    run.status === 'error' ? 'text-[var(--danger)]' :
                    run.status === 'running' ? 'text-[var(--accent)]' :
                    'text-[var(--text-muted)]'
                  }`}>{run.status}</span>
                </div>

                {/* Model info */}
                <div className="text-[10px] text-[var(--text-muted)] mb-1.5">{run.model}</div>

                {/* Streaming output */}
                {(run.output || run.error) && (
                  <pre className="text-[11px] text-[var(--text-secondary)] bg-[var(--bg-primary)] rounded-lg p-2 max-h-[100px] overflow-y-auto whitespace-pre-wrap font-mono leading-relaxed">
                    {run.error ? (
                      <span className="text-[var(--danger)]">{run.error}</span>
                    ) : (
                      run.output
                    )}
                  </pre>
                )}
              </div>
            ))
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-2 pt-2 border-t border-[var(--border)] shrink-0">
          {phase === 'running' && anyRunning && (
            <button onClick={stopAll}
              className="px-4 py-2 rounded-lg bg-[var(--danger)] text-white text-sm font-medium hover:opacity-90 transition-all flex items-center gap-1.5">
              <Square className="w-3.5 h-3.5" />
              Stop All
            </button>
          )}
          {phase === 'done' && (
            <button onClick={onClose}
              className="flex-1 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:opacity-90 transition-all">
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
