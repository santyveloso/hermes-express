import { useState, useEffect, useCallback, useRef } from 'react'
import {
  ListTodo, Plus, MessageSquare, BarChart3, Users,
  Clock, CheckCircle2, AlertCircle, ArrowRight,
  Loader2, Activity
} from 'lucide-react'
import { useTasksStore } from '../stores/tasksStore'
import { useAgentsStore } from '../stores/agentsStore'
import { useChatStore } from '../stores/chatStore'
import { useNotificationStore } from '../stores/notificationStore'
import { fetchRecentEvents, type RecentEvent } from '../lib/appApi'
import { COLUMNS, type TaskStatus } from '../types/multiagent'
import ChatInput from './ChatInput'

interface HomePageProps {
  onNavigate: (view: string) => void
  onCreateTask: () => void
}

interface ActivityEntry {
  id: string
  text: string
  time: string
  type: 'task' | 'agent' | 'cron' | 'run' | 'system'
  icon: string
}

const TASK_STATUS_LABELS: Record<TaskStatus, string> = Object.fromEntries(
  COLUMNS.map((column) => [column.id, column.title])
) as Record<TaskStatus, string>

const TASK_STATUS_COLORS: Record<TaskStatus, string> = Object.fromEntries(
  COLUMNS.map((column) => [column.id, column.color])
) as Record<TaskStatus, string>

function getGreeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

function formatTime(iso: string): string {
  try {
    const d = new Date(iso)
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  } catch {
    return '—'
  }
}

export default function HomePage({ onNavigate, onCreateTask }: HomePageProps) {
  const { tasks, fetchFromBridge: fetchTasks, loading: tasksLoading } = useTasksStore()
  const { agents, fetchFromBridge: fetchAgents, loading: agentsLoading } = useAgentsStore()
  const sessions = useChatStore(s => s.sessions)
  const activeSessionId = useChatStore(s => s.activeSessionId)
  const messagesBySession = useChatStore(s => s.messagesBySession)
  const { notifications, unreadCount } = useNotificationStore()

  const [events, setEvents] = useState<ActivityEntry[]>([])
  const [eventsLoading, setEventsLoading] = useState(true)
  const [dataLoaded, setDataLoaded] = useState(false)

  // Fetch all data on mount
  useEffect(() => {
    const load = async () => {
      await Promise.allSettled([
        fetchTasks(),
        fetchAgents(),
      ])
      setDataLoaded(true)
    }
    load()
  }, [fetchTasks, fetchAgents])

  // Fetch recent events on mount and poll
  useEffect(() => {
    const loadEvents = async () => {
      try {
        const raw = await fetchRecentEvents()
        const mapped: ActivityEntry[] = raw.slice(0, 5).map((e: RecentEvent) => {
          let text = e.event_type
          let type: ActivityEntry['type'] = 'system'
          try {
            const payload = JSON.parse(e.payload_json)
            if (payload.delta) text = `"${payload.delta.slice(0, 60)}"`
            else if (payload.error) text = payload.error
            else if (payload.output) text = payload.output.slice(0, 60)
            else if (payload.tool) text = `${payload.tool}: ${payload.preview || 'running'}`
          } catch {}

          if (text.includes('run.completed') || e.event_type === 'run.completed') {
            text = 'Run completed'
            type = 'run'
          } else if (text.includes('run.failed') || e.event_type === 'run.failed') {
            text = 'Run failed'
            type = 'run'
          } else if (text.includes('run.start') || e.event_type === 'run.started') {
            text = 'Run started'
            type = 'run'
          } else if (text.includes('tool.call') || e.event_type === 'tool.started') {
            text = 'Tool started'
            type = 'system'
          } else if (text.includes('tool.completed') || e.event_type === 'tool.completed') {
            text = 'Tool completed'
            type = 'system'
          }

          return {
            id: e.id,
            text,
            time: e.created_at,
            type,
            icon: type === 'run' ? '▶' : type === 'system' ? '⚙' : '●',
          }
        })
        setEvents(mapped)
      } catch {
        // Fallback to notifications from the store if bridge events fail
        const notifActivities: ActivityEntry[] = notifications.slice(0, 5).map((n) => ({
          id: n.id,
          text: n.title,
          time: n.created_at,
          type: n.type === 'error' ? 'system' : n.type === 'task_complete' ? 'task' : 'system',
          icon: n.type === 'error' ? '!' : n.type === 'task_complete' ? '✓' : '●',
        }))
        setEvents(notifActivities)
      } finally {
        setEventsLoading(false)
      }
    }
    loadEvents()
    const interval = setInterval(loadEvents, 15000)
    return () => clearInterval(interval)
  }, [notifications])

  // Compute stats
  const totalTasks = tasks.length
  const openTasks = tasks.filter((t) => t.status !== 'done').length
  const doneToday = tasks.filter((t) => {
    if (t.status !== 'done') return false
    const today = new Date()
    const taskDate = new Date(t.updated_at)
    return taskDate.toDateString() === today.toDateString()
  }).length

  const taskCounts = COLUMNS.map((col) => ({
    ...col,
    count: tasks.filter((t) => t.status === col.id).length,
  }))

  const activeSessions = sessions.filter((s) => {
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000
    return new Date(s.updated_at).getTime() > oneDayAgo
  }).length

  const agentsOnline = agents.filter((a) => a.status === 'idle' || a.status === 'busy').length

  const isLoading = !dataLoaded || tasksLoading || agentsLoading

  const handleNewChat = useCallback(() => {
    const state = useChatStore.getState()
    if (!state.activeSessionId) state.addSession()
    onNavigate('chat')
  }, [onNavigate])

  // When user sends a message from HomePage ChatInput, navigate to chat view
  // so they can see the conversation. Use null to distinguish "initial mount"
  // (no tracking) from "tracking messages — detect growth".
  const prevMsgCount = useRef<number | null>(null)
  useEffect(() => {
    const sid = activeSessionId
    if (!sid) {
      prevMsgCount.current = null
      return
    }
    const msgs = messagesBySession[sid] || []
    if (prevMsgCount.current !== null && msgs.length > prevMsgCount.current) {
      // New message appeared — user must have sent from ChatInput, go to chat view
      onNavigate('chat')
    }
    prevMsgCount.current = msgs.length
  }, [messagesBySession, activeSessionId, onNavigate])

  if (isLoading && !dataLoaded) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)]" />
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-6xl mx-auto px-6 py-6">
          {/* Greeting */}
          <div className="mb-6">
            <h1 className="text-2xl font-semibold text-[var(--text-primary)] tracking-tight">
              {getGreeting()}
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Welcome back — here's your overview
            </p>
          </div>

          {/* Two-column layout */}
          <div className="flex flex-col lg:flex-row gap-5">
            {/* Left column — Task Summary (~35%) */}
            <div className="w-full lg:w-[35%] shrink-0">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/50 overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
                  <div className="flex items-center gap-2">
                    <ListTodo className="w-4 h-4 text-[var(--accent)]" />
                    <span className="text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider">
                      Active Tasks
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-[var(--text-muted)]">
                    {openTasks} open
                  </span>
                </div>

                {/* Task counts by status */}
                <div className="p-4 space-y-3">
                  {totalTasks > 0 ? (
                    taskCounts.map((item) => (
                      <div key={item.id}>
                        <div className="flex items-center justify-between mb-1">
                          <div className="flex items-center gap-2">
                            <div
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: item.color }}
                            />
                            <span className="text-xs text-[var(--text-primary)]">
                              {TASK_STATUS_LABELS[item.id]}
                            </span>
                          </div>
                          <span className="text-xs font-mono text-[var(--text-muted)]">
                            {item.count}
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-[var(--bg-tertiary)]/60 overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${totalTasks > 0 ? (item.count / totalTasks) * 100 : 0}%`,
                              backgroundColor: item.color,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-6 text-center">
                      <CheckCircle2 className="w-8 h-8 mx-auto text-[var(--text-muted)] mb-2 opacity-50" />
                      <p className="text-xs text-[var(--text-muted)]">No tasks yet</p>
                      <button
                        onClick={onCreateTask}
                        className="mt-2 text-xs text-[var(--accent)] hover:underline"
                      >
                        Create your first task
                      </button>
                    </div>
                  )}

                  {doneToday > 0 && (
                    <div className="pt-2 border-t border-[var(--border)]">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[var(--success)]">✓ Done today</span>
                        <span className="font-mono text-[var(--text-muted)]">{doneToday}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* View all link */}
                <div className="px-4 py-2.5 border-t border-[var(--border)]">
                  <button
                    onClick={() => onNavigate('tasks')}
                    className="flex items-center gap-1 text-xs text-[var(--accent)] hover:text-[var(--accent-hover)] transition-colors"
                  >
                    View all tasks
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>

            {/* Right column — Main content (~65%) */}
            <div className="flex-1 min-w-0 space-y-5">
              {/* Stats cards row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Active Tasks */}
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/50 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase tracking-wider">
                      Active Tasks
                    </span>
                    <ListTodo className="w-4 h-4 text-[var(--accent)]" />
                  </div>
                  <div className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
                    {openTasks}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-1">
                    {doneToday > 0 ? `${doneToday} completed today` : 'No completions today'}
                  </div>
                </div>

                {/* Sessions */}
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/50 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase tracking-wider">
                      Active Sessions
                    </span>
                    <MessageSquare className="w-4 h-4 text-[var(--accent)]" />
                  </div>
                  <div className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
                    {activeSessions}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-1">
                    {activeSessions > 0
                      ? `Active in last 24h · ${sessions.length} total`
                      : 'No recent activity'}
                  </div>
                </div>

                {/* Agents Online */}
                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/50 p-4">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-mono text-[var(--text-muted)] uppercase tracking-wider">
                      Agents Online
                    </span>
                    <Users className="w-4 h-4 text-[var(--accent)]" />
                  </div>
                  <div className="text-2xl font-bold text-[var(--text-primary)] tracking-tight">
                    {agentsOnline}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] mt-1">
                    {agents.length > 0
                      ? `${agents.length} total in pool`
                      : 'No agents configured'}
                  </div>
                </div>
              </div>

              {/* Quick actions row */}
              <div>
                <h3 className="text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider mb-3">
                  Quick Actions
                </h3>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <QuickActionButton
                    icon={<Plus className="w-4 h-4" />}
                    label="New Task"
                    onClick={onCreateTask}
                    color="var(--accent)"
                  />
                  <QuickActionButton
                    icon={<MessageSquare className="w-4 h-4" />}
                    label="New Chat"
                    onClick={handleNewChat}
                    color="var(--success)"
                  />
                  <QuickActionButton
                    icon={<Users className="w-4 h-4" />}
                    label="Team"
                    onClick={() => onNavigate('agents')}
                    color="var(--warning)"
                  />
                  <QuickActionButton
                    icon={<BarChart3 className="w-4 h-4" />}
                    label="Insights"
                    onClick={() => onNavigate('dashboard')}
                    color="var(--accent)"
                  />
                </div>
              </div>

              {/* Recent activity feed */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-[var(--text-primary)] uppercase tracking-wider">
                    Recent Activity
                  </h3>
                  {events.length > 0 && (
                    <button
                      onClick={() => onNavigate('dashboard')}
                      className="text-[10px] text-[var(--accent)] hover:underline"
                    >
                      View all
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/50 overflow-hidden">
                  {eventsLoading ? (
                    <div className="flex items-center justify-center py-8">
                      <Loader2 className="w-4 h-4 animate-spin text-[var(--text-muted)]" />
                    </div>
                  ) : events.length > 0 ? (
                    <div className="divide-y divide-[var(--border)]">
                      {events.map((entry) => (
                        <div
                          key={entry.id}
                          className="flex items-center gap-3 px-4 py-2.5 hover:bg-[var(--bg-tertiary)]/30 transition-colors"
                        >
                          <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] ${
                            entry.type === 'run'
                              ? 'bg-[var(--success)]/10 text-[var(--success)]'
                              : entry.type === 'system'
                              ? 'bg-[var(--accent)]/10 text-[var(--accent)]'
                              : 'bg-[var(--warning)]/10 text-[var(--warning)]'
                          }`}>
                            {entry.type === 'run' ? '▶' : entry.type === 'system' ? '⚙' : '●'}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs text-[var(--text-primary)] truncate">{entry.text}</p>
                            <p className="text-[10px] text-[var(--text-muted)] mt-0.5">
                              {formatRelativeTime(entry.time)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-8 text-center">
                      <Activity className="w-6 h-6 mx-auto text-[var(--text-muted)] mb-2 opacity-50" />
                      <p className="text-xs text-[var(--text-muted)]">
                        No activity yet. Start a chat or create a task to see events here.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Chat input at bottom */}
      <div className="shrink-0 border-t border-[var(--border)] bg-[var(--bg-primary)]">
        <ChatInput />
      </div>
    </div>
  )
}

function QuickActionButton({
  icon,
  label,
  onClick,
  color,
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  color: string
}) {
  return (
    <button
      onClick={onClick}
      className="flex items-center gap-2.5 px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)]/50 hover:bg-[var(--bg-tertiary)]/50 transition-all hover:border-[var(--accent)]/30 group"
    >
      <div
        className="w-8 h-8 rounded-lg flex items-center justify-center transition-colors"
        style={{ backgroundColor: `${color}15`, color }}
      >
        {icon}
      </div>
      <span className="text-xs font-medium text-[var(--text-primary)] group-hover:text-[var(--accent)] transition-colors">
        {label}
      </span>
    </button>
  )
}
