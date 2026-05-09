import { useState, useEffect } from 'react'
import { fetchDashboardMetrics, type DashboardMetrics, fetchHealthDetailed, type HealthDetailed } from '../lib/dashboard'
import { useChatStore } from '../stores/chatStore'
import { useCronStore } from '../stores/cronStore'
import { useTasksStore } from '../stores/tasksStore'
import { useAgentsStore } from '../stores/agentsStore'
import { COLUMNS, type TaskStatus } from '../types/multiagent'
import { Loader2 } from 'lucide-react'
import DashboardEventLog from './DashboardEventLog'

type PlatformState = NonNullable<HealthDetailed['platforms']>[string]

function buildActivitySparkline(sessions: { id: string; updated_at: string; message_count?: number }[], messagesBySession: Record<string, unknown[]>): number[] {
  const buckets = Array.from({ length: 12 }, () => 0)
  const now = new Date()
  const dayMs = 24 * 60 * 60 * 1000

  sessions.forEach((session) => {
    const updated = new Date(session.updated_at).getTime()
    if (Number.isNaN(updated)) return
    const daysAgo = Math.floor((now.getTime() - updated) / dayMs)
    if (daysAgo < 0 || daysAgo >= buckets.length) return
    const index = buckets.length - 1 - daysAgo
    const localCount = messagesBySession[session.id]?.length ?? 0
    buckets[index] += Math.max(session.message_count ?? localCount, localCount, 1)
  })

  return buckets
}

function formatRelativeTime(value?: string | null): string {
  if (!value) return 'Not scheduled'
  const timestamp = new Date(value).getTime()
  if (Number.isNaN(timestamp)) return value
  const diffMs = timestamp - Date.now()
  const absMs = Math.abs(diffMs)
  const minute = 60 * 1000
  const hour = 60 * minute
  const day = 24 * hour
  const suffix = diffMs >= 0 ? 'from now' : 'ago'

  if (absMs < minute) return diffMs >= 0 ? 'soon' : 'just now'
  if (absMs < hour) return `${Math.round(absMs / minute)}m ${suffix}`
  if (absMs < day) return `${Math.round(absMs / hour)}h ${suffix}`
  return `${Math.round(absMs / day)}d ${suffix}`
}

const TASK_STATUS_LABELS: Record<TaskStatus, string> = Object.fromEntries(
  COLUMNS.map((column) => [column.id, column.title])
) as Record<TaskStatus, string>

function statusDotClass(status: string): string {
  switch (status) {
    case 'busy':
    case 'starting':
    case 'running':
      return 'bg-[var(--theme-warning)]'
    case 'error':
    case 'stopped':
      return 'bg-[var(--theme-danger)]'
    case 'frozen':
      return 'bg-[var(--theme-muted)]'
    default:
      return 'bg-[var(--theme-success)]'
  }
}

export default function Dashboard() {
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [loading, setLoading] = useState(true)
  const [health, setHealth] = useState<HealthDetailed | null>(null)
  const [fetchFailed, setFetchFailed] = useState(false)
  const { sessions, messagesBySession } = useChatStore()
  const { jobs: cronJobs, fetchJobs: fetchCronJobs, loading: cronLoading } = useCronStore()
  const { tasks, fetchFromBridge: fetchTasksFromBridge } = useTasksStore()
  const { agents, fetchFromBridge: fetchAgentsFromBridge } = useAgentsStore()

  useEffect(() => {
    const load = async () => {
      try {
        const [m, h] = await Promise.all([
          fetchDashboardMetrics(),
          fetchHealthDetailed(),
          fetchCronJobs(),
          fetchTasksFromBridge(),
          fetchAgentsFromBridge(),
        ])
        setMetrics(m)
        setHealth(h)
        setFetchFailed(!m && !h)
      } catch (err) {
        console.error('Failed to load dashboard:', err)
        setFetchFailed(true)
      } finally {
        setLoading(false)
      }
    }
    load()
    const interval = setInterval(load, 15000)
    return () => clearInterval(interval)
  }, [fetchAgentsFromBridge, fetchCronJobs, fetchTasksFromBridge])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--theme-muted)]" />
      </div>
    )
  }

  const modelCount = metrics?.models.length ?? 0
  const isHealthy = health?.status === 'ok'
  const platformStates: Record<string, PlatformState> = health?.platforms ?? {}
  const platformCount = Object.keys(platformStates).length
  const connectedPlatforms = Object.values(platformStates).filter((p) => p.state === 'connected').length
  const activeAgents = health?.active_agents ?? 0
  const displaySparkline = buildActivitySparkline(sessions, messagesBySession)
  const activityTotal = displaySparkline.reduce((a, b) => a + b, 0)
  const maxActivity = Math.max(...displaySparkline, 1)
  const activeCronJobs = cronJobs.filter((job) => job.active !== false && job.status !== 'paused')
  const upcomingCronJobs = [...activeCronJobs]
    .filter((job) => Boolean(job.next_run))
    .sort((a, b) => new Date(a.next_run || 0).getTime() - new Date(b.next_run || 0).getTime())
    .slice(0, 3)
  const taskCounts = COLUMNS.map((column) => ({
    ...column,
    count: tasks.filter((task) => task.status === column.id).length,
  }))
  const totalTasks = tasks.length
  const openTasks = tasks.filter((task) => task.status !== 'done').length
  const busiestTaskStatus = taskCounts.reduce((top, item) => item.count > top.count ? item : top, taskCounts[0])
  const visibleAgents = agents.slice(0, 5)
  const busyAgents = agents.filter((agent) => ['busy', 'starting'].includes(agent.status)).length
  const availableAgents = agents.filter((agent) => agent.status === 'idle').length

  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      {/* Header */}
      <div className="mb-6 flex justify-between items-end">
        <div>
          <h1 className="text-xl font-semibold text-[var(--theme-text)] tracking-tight">System Overview</h1>
          <p className="text-xs text-[var(--theme-muted)] mt-1">
            {fetchFailed
              ? 'Offline mode — start hermes gateway for live data'
              : 'Live Agent Status & Metrics'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${fetchFailed ? 'bg-[var(--theme-warning)]' : isHealthy ? 'bg-[var(--theme-success)]' : 'bg-[var(--theme-danger)]'}`} />
          <span className="text-[10px] font-mono text-[var(--theme-muted)] uppercase tracking-wider">
            {fetchFailed ? 'Offline' : isHealthy ? 'Healthy' : 'Error'}
          </span>
        </div>
      </div>

      {/* Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">

        {/* KPI Row */}
        <div className="lg:col-span-12 grid grid-cols-2 md:grid-cols-4 gap-4">
          <KpiCard
            icon="wifi"
            label="API Status"
            value={fetchFailed ? '—' : isHealthy ? 'Online' : 'Error'}
            sub={fetchFailed ? 'No connection' : 'Operational'}
            accent
          />
          <KpiCard
            icon="hub"
            label="Platforms"
            value={fetchFailed ? '—' : `${connectedPlatforms}/${platformCount}`}
            sub={fetchFailed ? 'No connection' : 'Connected'}
            accent
          />
          <KpiCard
            icon="memory"
            label="Models"
            value={String(modelCount || (fetchFailed ? '—' : '0'))}
            sub={fetchFailed ? 'Offline' : 'Available'}
            accent
          />
          <KpiCard
            icon="smart_toy"
            label="Agents"
            value={fetchFailed ? '—' : String(activeAgents)}
            sub={fetchFailed ? 'No data' : 'Active'}
            accent
          />
        </div>

        {/* Sparkline / Activity */}
        <div className="lg:col-span-8 glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-[var(--theme-accent)]">timeline</span>
              <span className="text-xs font-medium text-[var(--theme-muted)] uppercase tracking-wider">
                Local Chat Activity
              </span>
            </div>
            <span className="text-[10px] text-[var(--theme-muted)] font-mono">
              {activityTotal} message/session events · last 12 days
            </span>
          </div>
          <div className="flex items-end gap-[3px] h-16">
            {displaySparkline.map((val, i) => (
              <div key={i} className="flex-1 rounded-sm transition-all duration-300 hover:opacity-80"
                style={{
                  height: `${val === 0 ? 10 : Math.max((val / maxActivity) * 100, 20)}%`,
                  background: 'linear-gradient(to top, var(--theme-accent), var(--theme-accent-hover))',
                  opacity: val === 0 ? 0.18 : 0.35 + (val / maxActivity) * 0.65,
                }}
              />
            ))}
          </div>
          {activityTotal === 0 && (
            <p className="text-[10px] text-[var(--theme-muted)] mt-3">No local chat activity yet.</p>
          )}
        </div>

        {/* Platform Details / Agent List */}
        <div className="lg:col-span-4 glass-card rounded-2xl p-5">
          {!fetchFailed && platformCount > 0 ? (
            <>
              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-medium text-[var(--theme-muted)] uppercase tracking-wider">Platforms</span>
                <button className="text-[var(--theme-muted)] hover:text-[var(--theme-accent)] transition-colors">
                  <span className="material-symbols-outlined text-lg">more_horiz</span>
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {Object.entries(platformStates).slice(0, 5).map(([name, state]) => (
                  <div key={name}
                    className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--theme-card)]/40 border border-[var(--theme-glass-border)]">
                    <div className={`w-2 h-2 rounded-full shrink-0 ${
                      state.state === 'connected' ? 'bg-[var(--theme-success)]' : 'bg-[var(--theme-danger)]'
                    } ${state.state === 'connected' ? 'shadow-[0_0_6px_var(--theme-success)]' : ''}`} />
                    <span className="text-xs text-[var(--theme-text)] capitalize truncate">{name.replace('_', ' ')}</span>
                    <span className={`text-[10px] ml-auto font-mono ${
                      state.state === 'connected' ? 'text-[var(--theme-success)]' : 'text-[var(--theme-danger)]'
                    }`}>{state.state}</span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center h-full text-center py-4">
              <span className="material-symbols-outlined text-2xl text-[var(--theme-muted)] mb-2">hub</span>
              <p className="text-xs text-[var(--theme-muted)]">
                {fetchFailed ? 'Server offline' : 'No platforms connected'}
              </p>
            </div>
          )}
        </div>

        {/* Cron Jobs Panel */}
        <div className="lg:col-span-4 glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-[var(--theme-accent)]">calendar_clock</span>
              <span className="text-xs font-medium text-[var(--theme-muted)] uppercase tracking-wider">Cron Jobs</span>
            </div>
            <span className="text-[10px] text-[var(--theme-muted)] font-mono">
              {activeCronJobs.length}/{cronJobs.length} active
            </span>
          </div>
          <div className="flex flex-col gap-2">
            {cronLoading ? (
              <div className="flex items-center gap-2 text-xs text-[var(--theme-muted)] py-4">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading jobs...
              </div>
            ) : upcomingCronJobs.length > 0 ? (
              upcomingCronJobs.map((job) => (
                <div key={job.id} className="p-2.5 rounded-xl bg-[var(--theme-card)]/40 border border-[var(--theme-glass-border)]">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--theme-success)]" />
                    <span className="text-xs text-[var(--theme-text)] truncate">{job.name || job.id}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--theme-muted)] font-mono">
                    <span className="truncate">{job.schedule || 'manual'}</span>
                    <span className="shrink-0">{formatRelativeTime(job.next_run)}</span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-4 text-center">
                <span className="material-symbols-outlined text-2xl text-[var(--theme-muted)] mb-2">event_busy</span>
                <p className="text-xs text-[var(--theme-muted)]">No upcoming cron runs</p>
              </div>
            )}
          </div>
        </div>

        {/* Kanban Task Stats */}
        <div className="lg:col-span-4 glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-[var(--theme-accent)]">view_kanban</span>
              <span className="text-xs font-medium text-[var(--theme-muted)] uppercase tracking-wider">Kanban</span>
            </div>
            <span className="text-[10px] text-[var(--theme-muted)] font-mono">{openTasks} open</span>
          </div>
          <div className="space-y-2">
            {totalTasks > 0 ? taskCounts.map((item) => (
              <DashboardProgressRow
                key={item.id}
                label={TASK_STATUS_LABELS[item.id]}
                value={item.count}
                total={totalTasks}
                color={item.color}
              />
            )) : (
              <div className="py-4 text-center">
                <span className="material-symbols-outlined text-2xl text-[var(--theme-muted)] mb-2">task_alt</span>
                <p className="text-xs text-[var(--theme-muted)]">No native tasks loaded</p>
              </div>
            )}
          </div>
          {totalTasks > 0 && (
            <p className="text-[10px] text-[var(--theme-muted)] mt-3 font-mono">
              busiest lane: {busiestTaskStatus.title.toLowerCase()} ({busiestTaskStatus.count})
            </p>
          )}
        </div>

        {/* Agent Pool Mini View */}
        <div className="lg:col-span-4 glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-[var(--theme-accent)]">smart_toy</span>
              <span className="text-xs font-medium text-[var(--theme-muted)] uppercase tracking-wider">Agent Pool</span>
            </div>
            <span className="text-[10px] text-[var(--theme-muted)] font-mono">{availableAgents} idle · {busyAgents} busy</span>
          </div>
          <div className="flex flex-col gap-2">
            {visibleAgents.length > 0 ? visibleAgents.map((agent) => (
              <div key={agent.id} className="flex items-center gap-3 p-2.5 rounded-xl bg-[var(--theme-card)]/40 border border-[var(--theme-glass-border)]">
                <span className="text-sm">{agent.persona?.emoji || '🤖'}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-[var(--theme-text)] truncate">{agent.name}</div>
                  <div className="text-[10px] text-[var(--theme-muted)] truncate font-mono">{agent.model}</div>
                </div>
                <span className={`w-2 h-2 rounded-full ${statusDotClass(agent.status)}`} />
                <span className="text-[10px] text-[var(--theme-muted)] font-mono capitalize">{agent.status}</span>
              </div>
            )) : (
              <div className="py-4 text-center">
                <span className="material-symbols-outlined text-2xl text-[var(--theme-muted)] mb-2">robot_2</span>
                <p className="text-xs text-[var(--theme-muted)]">No agents in pool</p>
              </div>
            )}
          </div>
        </div>

        {/* Models / Server Details */}
        {health && !fetchFailed && (
          <div className="lg:col-span-6 glass-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-[var(--theme-muted)] uppercase tracking-wider">Server Details</span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <ServerRow label="Status" value={health.status || '—'} />
              <ServerRow label="Gateway" value={health.gateway_state || '—'} />
              <ServerRow label="Platform" value={health.platform || '—'} />
              <ServerRow label="PID" value={health.pid ? String(health.pid) : '—'} />
            </div>
          </div>
        )}

        {/* Available Models */}
        {metrics && metrics.models.length > 0 && !fetchFailed && (
          <div className="lg:col-span-6 glass-card rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-[var(--theme-muted)] uppercase tracking-wider">
                Available Models ({modelCount})
              </span>
            </div>
            <div className="flex flex-col gap-1.5 max-h-[200px] overflow-y-auto">
              {metrics.models.slice(0, 8).map((model) => (
                <div key={model.id}
                  className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--theme-card)]/30 border border-[var(--theme-glass-border)]">
                  <span className="material-symbols-outlined text-sm text-[var(--theme-accent)]">memory</span>
                  <span className="text-xs text-[var(--theme-text)] font-mono truncate">{model.id}</span>
                  {model.owned_by && (
                    <span className="text-[10px] text-[var(--theme-muted)] ml-auto shrink-0">{model.owned_by}</span>
                  )}
                </div>
              ))}
              {metrics.models.length > 8 && (
                <p className="text-[10px] text-[var(--theme-muted)] text-center py-1">
                  +{metrics.models.length - 8} more models
                </p>
              )}
            </div>
          </div>
        )}

        {/* Offline warning */}
        {fetchFailed && (
          <div className="lg:col-span-6 glass-card rounded-2xl p-5 border-l-4 border-l-[var(--theme-warning)]/50">
            <div className="flex items-start gap-3">
              <span className="material-symbols-outlined text-[var(--theme-warning)]">warning</span>
              <div>
                <h3 className="text-sm font-medium text-[var(--theme-text)] mb-1">Not Connected</h3>
                <p className="text-xs text-[var(--theme-muted)] leading-relaxed">
                  Run <code className="text-[var(--theme-accent)] font-mono">hermes gateway run</code> in WSL to see live metrics.
                  Auto-refreshes every 15s.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Event Log */}
        <DashboardEventLog />
      </div>
    </div>
  )
}

function KpiCard({ icon, label, value, sub, accent }: { icon: string; label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className="glass-card rounded-2xl p-4 flex flex-col justify-between"
      style={accent ? { borderColor: 'color-mix(in srgb, var(--theme-accent) 20%, transparent)' } : undefined}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-[10px] font-mono text-[var(--theme-muted)] uppercase tracking-widest">{label}</span>
        <span className="material-symbols-outlined text-lg text-[var(--theme-muted)]/50">{icon}</span>
      </div>
      <div>
        <div className="text-2xl font-bold text-[var(--theme-text)] tracking-tight">{value}</div>
        <div className="text-[10px] text-[var(--theme-muted)] mt-1 flex items-center gap-1">{sub}</div>
      </div>
    </div>
  )
}

function DashboardProgressRow({ label, value, total, color }: { label: string; value: number; total: number; color: string }) {
  const percent = total > 0 ? Math.round((value / total) * 100) : 0

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] text-[var(--theme-text)]">{label}</span>
        <span className="text-[10px] text-[var(--theme-muted)] font-mono">{value}</span>
      </div>
      <div className="h-1.5 rounded-full bg-[var(--theme-card)]/60 overflow-hidden border border-[var(--theme-glass-border)]/60">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${percent}%`, background: color }}
        />
      </div>
    </div>
  )
}

function ServerRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[var(--theme-card)]/30 rounded-xl px-3 py-2 border border-[var(--theme-glass-border)]">
      <span className="text-[10px] text-[var(--theme-muted)] block font-mono uppercase tracking-wider">{label}</span>
      <span className={`text-xs font-mono text-[var(--theme-text)] mt-0.5 block ${value === '—' ? 'opacity-50' : ''}`}>{value}</span>
    </div>
  )
}
