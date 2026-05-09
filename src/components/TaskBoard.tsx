import { useState, useEffect, useCallback } from 'react'
import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors } from '@dnd-kit/core'
import { useTasksStore } from '../stores/tasksStore'
import { useAgentsStore } from '../stores/agentsStore'
import { COLUMNS, type Task, type TaskStatus } from '../types/multiagent'
import TaskColumn from './TaskColumn'
import TaskCard from './TaskCard'
import TaskForm from './TaskForm'
import TaskDetailPanel from './TaskDetailPanel'
import OfflineBanner, { onBridgeReconnect } from './OfflineBanner'
import { startTaskExecution } from '../lib/bridge'
import { Plus, Search, Archive, ClipboardList } from 'lucide-react'
import { useToastStore } from '../stores/toastStore'
import { useNotificationStore } from '../stores/notificationStore'
import EmptyState from './EmptyState'
import { t } from '../lib/i18n'

interface TaskBoardProps {
  onNavigate?: (view: 'archive') => void
}

export default function TaskBoard({ onNavigate }: TaskBoardProps) {
  const { tasks, loading, error, moveTask, createTask, updateTask, deleteTask, archiveTask, stopTask, fetchFromBridge, triggerAnim } = useTasksStore()
  const { agents, getAgentsByProfile, updateAgentStatus, updateAgentTask } = useAgentsStore()
  const addToast = useToastStore(s => s.addToast)
  const addNotification = useNotificationStore(s => s.addNotification)
  const [activeTask, setActiveTask] = useState<Task | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [editingTask, setEditingTask] = useState<Task | null>(null)
  const [detailTask, setDetailTask] = useState<Task | null>(null)
  const [filterStatus, setFilterStatus] = useState<TaskStatus | 'all'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [latestEventId, setLatestEventId] = useState(0)
  const BRIDGE_BASE = 'http://127.0.0.1:8643'

  // Filter tasks by status and search
  const filteredTasks = tasks.filter(t => {
    if (filterStatus !== 'all' && t.status !== filterStatus) return false
    if (!searchQuery.trim()) return true
    const q = searchQuery.toLowerCase()
    return t.title.toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q) || (t.assignee_profile || '').toLowerCase().includes(q)
  })

  // Fetch real tasks from bridge on mount
  useEffect(() => {
    fetchFromBridge()
  }, [fetchFromBridge])

  // Poll kanban events — lightweight check for board changes.
  // Only re-fetches the full board when events have occurred,
  // instead of polling the full board every N seconds.
  const checkKanbanEvents = useCallback(async () => {
    try {
      const res = await fetch(`${BRIDGE_BASE}/v1/kanban/events?since=${latestEventId}`, {
        signal: AbortSignal.timeout(3000),
      })
      if (!res.ok) return
      const data = await res.json()
      if (data.changed) {
        setLatestEventId(data.latest_event_id)
        fetchFromBridge()
      } else if (data.latest_event_id > latestEventId) {
        setLatestEventId(data.latest_event_id)
      }
    } catch {
      // Bridge might be offline — try again next interval
    }
  }, [latestEventId, fetchFromBridge])

  useEffect(() => {
    const id = window.setInterval(checkKanbanEvents, 3000)
    checkKanbanEvents() // immediate first check
    return () => window.clearInterval(id)
  }, [checkKanbanEvents])

  // Also re-fetch when bridge reconnects after being offline
  useEffect(() => {
    const unsub = onBridgeReconnect((connected) => {
      if (connected) {
        setLatestEventId(0)
        fetchFromBridge()
      }
    })
    return () => { unsub() }
  }, [fetchFromBridge])

  // Sync agent status when tasks change status
  const syncAgentAssignment = useCallback((taskId: string, newStatus: TaskStatus, assignee?: string) => {
    if (!assignee) return
    const profileAgents = getAgentsByProfile(assignee)
    if (profileAgents.length === 0) return
    const targetAgent = profileAgents[0] // use first matching agent

    if (newStatus === 'in_progress') {
      updateAgentStatus(targetAgent.id, 'busy')
      updateAgentTask(targetAgent.id, taskId)
    } else if (newStatus === 'done' || newStatus === 'review') {
      updateAgentStatus(targetAgent.id, 'idle')
      updateAgentTask(targetAgent.id, undefined)
    }
  }, [getAgentsByProfile, updateAgentStatus, updateAgentTask])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  )

  const nextStatus = (status: TaskStatus): TaskStatus | null => {
    if (status === 'todo') return 'ready'
    if (status === 'ready') return 'in_progress'
    if (status === 'review') return 'done'
    return null
  }

  const statusLabel = (status: TaskStatus) => COLUMNS.find(c => c.id === status)?.title || status.replace('_', ' ')

  const assignedProfiles = (task: Task) => (
    task.assignee_profiles && task.assignee_profiles.length > 0
      ? task.assignee_profiles
      : task.assignee_profile
      ? [task.assignee_profile]
      : []
  )

  const runAssignedAgents = async (task: Task) => {
    const profiles = assignedProfiles(task)
    if (profiles.length === 0) {
      addToast('Moved to In Progress — no agents assigned', 'info')
      return
    }
    const prompt = task.description
      ? `Task: ${task.title}\n\nDescription: ${task.description}\n\nWork on this task and report back when done.`
      : `Task: ${task.title}\n\nWork on this task and report back when done.`
    const models = Object.fromEntries(
      profiles.map(profile => [profile, agents.find(a => a.profile === profile)?.model || profile])
    )
    const res = await startTaskExecution(task.id, profiles, prompt, models)
    if (res.ok) {
      addNotification({ title: 'Agents started', message: `${profiles.join(', ')} → ${task.title}`, type: 'info' })
    } else {
      addToast(res.error || 'Failed to start agents', 'error')
    }
  }

  const handleAdvanceTask = async (task: Task) => {
    const targetStatus = nextStatus(task.status)
    if (!targetStatus) return
    await moveTask(task.id, targetStatus)
    syncAgentAssignment(task.id, targetStatus, task.assignee_profile)
    triggerAnim(task.id)
    addToast(`Moved to ${statusLabel(targetStatus)}`, 'success')
    if (targetStatus === 'in_progress') {
      void runAssignedAgents(task)
    }
  }

  const handleDragStart = (event: any) => {
    const task = tasks.find(t => t.id === event.active.id)
    if (task) setActiveTask(task)
  }

  const handleDragEnd = (event: any) => {
    setActiveTask(null)
    const { active, over } = event
    if (!over) return
    const taskId = String(active.id)
    const overId = String(over.id)
    const overColumnId = String(over.data?.current?.column || overId)

    // Check if dropped on a column directly
    const isOverColumn = COLUMNS.some(c => c.id === overId)
    const targetCol = isOverColumn ? overId : overColumnId

    if (COLUMNS.some(c => c.id === targetCol) && taskId !== targetCol) {
      const task = tasks.find(t => t.id === taskId)
      const taskStatus = task?.status
      // Dropped on a different column — move it
      if (taskStatus !== targetCol) {
        moveTask(taskId, targetCol as TaskStatus)
        syncAgentAssignment(taskId, targetCol as TaskStatus, task?.assignee_profile)
      }
      // If same column, the @dnd-kit sortable handles the visual reorder internally
    }
  }

  const totalTasks = tasks.length
  const statusCounts = COLUMNS.reduce((acc, col) => {
    acc[col.id] = tasks.filter(t => t.status === col.id).length
    return acc
  }, {} as Record<string, number>)

  return (
    <div className="h-full flex flex-col bg-[var(--bg-primary)]">
      {/* Header bar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--border)] shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="text-sm font-medium text-[var(--text-primary)]">Task Board</h1>
          <span className="text-[11px] text-[var(--text-muted)]">{totalTasks} tasks</span>
        </div>
        <div className="flex items-center gap-2">
          {/* Search */}
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1">
            <Search className="w-3 h-3 text-[var(--text-muted)]" />
            <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..." className="w-32 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none" />
          </div>
          {(['all', ...COLUMNS.map(c => c.id)] as const).map((s) => (
            <button key={s}
              onClick={() => setFilterStatus(s)}
              className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                filterStatus === s
                  ? 'bg-[var(--accent)] text-white'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}>
              {s === 'all' ? `All (${totalTasks})` : `${s.replace('_', ' ')} (${statusCounts[s] || 0})`}
            </button>
          ))}
          <button onClick={() => setShowForm(true)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:bg-[var(--accent-hover)] transition-colors">
            <Plus className="w-3 h-3" /> Add Task
          </button>
          {onNavigate && (
            <button onClick={() => onNavigate('archive')}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-[var(--text-muted)] text-xs hover:text-[var(--text-secondary)] hover:border-[var(--accent)]/30 transition-colors">
              <Archive className="w-3 h-3" /> Archive
            </button>
          )}
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="flex items-center gap-2 px-4 py-1.5 bg-[var(--danger)]/10 border-b border-[var(--danger)]/20 shrink-0">
          <span className="text-[11px] text-[var(--danger)] flex-1">{error}</span>
          <button onClick={() => fetchFromBridge()}
            className="text-[11px] font-medium text-[var(--danger)] hover:underline shrink-0">
            Retry
          </button>
        </div>
      )}

      {/* Loading state */}
      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2">
            <div className="w-5 h-5 border-2 border-[var(--accent)] border-t-transparent rounded-full animate-spin" />
            <span className="text-[11px] text-[var(--text-muted)]">Loading tasks...</span>
          </div>
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="w-7 h-7" />}
          title={t('tasks_no_tasks')}
          description="Create your first task to start organizing work. Pick a template below or add one manually."
          action={{ label: 'Create Task', onClick: () => setShowForm(true) }}
          examples={[
            {
              label: 'Plan a marketing campaign',
              onClick: () => {
                createTask({ title: 'Plan a marketing campaign' }).then(() => addToast('Created: Plan a marketing campaign', 'success'))
              },
            },
            {
              label: 'Organize weekly goals',
              onClick: () => {
                createTask({ title: 'Organize weekly goals' }).then(() => addToast('Created: Organize weekly goals', 'success'))
              },
            },
            {
              label: 'Research competitor analysis',
              onClick: () => {
                createTask({ title: 'Research competitor analysis' }).then(() => addToast('Created: Research competitor analysis', 'success'))
              },
            },
            {
              label: 'Set up daily standup notes',
              onClick: () => {
                createTask({ title: 'Set up daily standup notes' }).then(() => addToast('Created: Set up daily standup notes', 'success'))
              },
            },
          ]}
        />
      ) : (
        <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
          <div className="flex-1 overflow-x-auto flex gap-3 p-3">
            {COLUMNS.map((col) => {
              const colTasks = filteredTasks
                .filter(t => t.status === col.id)
                .sort((a, b) => a.order - b.order)
            return <TaskColumn key={col.id} column={col} tasks={colTasks}
              onEdit={setEditingTask}
              onClick={(task) => setDetailTask(task)}
              onRun={handleAdvanceTask}
              onDelete={(task) => {
                  if (window.confirm(`Delete "${task.title}"?`)) {
                    deleteTask(task.id)
                    addToast('Task archived', 'success')
                  }
                }}
              onArchive={async (task) => {
                const ok = await archiveTask(task.id)
                if (ok) {
                  addToast(`Archived: ${task.title}`, 'success')
                } else {
                  addToast('Archive failed', 'error')
                }
              }}
              onStop={async (task) => {
                const ok = await stopTask(task.id)
                if (ok) {
                  addToast(`Stopped: ${task.title} — moved to Ready`, 'success')
                } else {
                  addToast('Stop failed', 'error')
                }
              }} />
            })}
          </div>
          <DragOverlay>
            {activeTask ? <div className="opacity-80"><TaskCard task={activeTask} isDragging /></div> : null}
          </DragOverlay>
        </DndContext>
      )}

      {showForm && (
        <TaskForm
          onSubmit={(data) => {
            createTask(data).then((taskId) => {
              if (taskId) {
                addToast('Task created', 'success')
                if (data.assignee_profile && data.status === 'in_progress') {
                  syncAgentAssignment(taskId, 'in_progress', data.assignee_profile)
                }
              } else {
                addToast('Failed to create task on server (created locally)', 'error')
              }
            })
            setShowForm(false)
          }}
          onClose={() => setShowForm(false)}
        />
      )}

      {editingTask && (
        <TaskForm
          initial={editingTask}
          onSubmit={(data) => {
            updateTask(editingTask.id, data)
            addToast('Task updated', 'success')
            setEditingTask(null)
          }}
          onClose={() => setEditingTask(null)}
        />
      )}

      {detailTask && (
        <TaskDetailPanel
          task={detailTask}
          onClose={() => setDetailTask(null)}
        />
      )}
    </div>
  )
}
