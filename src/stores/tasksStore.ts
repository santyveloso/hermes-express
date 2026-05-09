import { create } from 'zustand'
import { type Task, type TaskStatus, type TaskPriority } from '../types/multiagent'
import { fetchTasks, createTask as bridgeCreateTask, completeTask as bridgeCompleteTask, updateTaskBridge, deleteTaskBridge, archiveTask as bridgeArchiveTask, stopTask as bridgeStopTask, type BridgeTask } from '../lib/bridge'

interface TasksStore {
  tasks: Task[]
  loading: boolean
  error: string | null
  animationTaskId: string | null
  fetchFromBridge: () => Promise<void>
  createTask: (t: Partial<Task>) => Promise<string | null>
  updateTask: (id: string, updates: Partial<Task>) => Promise<void>
  deleteTask: (id: string) => Promise<void>
  archiveTask: (id: string) => Promise<boolean>
  stopTask: (id: string) => Promise<boolean>
  moveTask: (id: string, status: TaskStatus) => Promise<void>
  reorderTask: (id: string, status: TaskStatus, order: number) => void
  getTasksByStatus: (status: TaskStatus) => Task[]
  triggerAnim: (id: string) => void
}

function bridgeToTask(b: BridgeTask, index: number): Task {
  const statusMap: Record<string, TaskStatus> = {
    todo: 'todo', pending: 'todo', triage: 'todo', ready: 'ready',
    in_progress: 'in_progress', running: 'in_progress',
    review: 'review', done: 'done',
  }
  const priorityMap: Record<number, TaskPriority> = {
    0: 'medium', 1: 'high', 2: 'critical',
  }
  const unixToIso = (ts: number | string | undefined): string => {
    if (!ts) return new Date().toISOString()
    const num = typeof ts === 'string' ? parseInt(ts, 10) : ts
    return new Date(num < 1e12 ? num * 1000 : num).toISOString()
  }
  return {
    id: b.id || `t_${Date.now()}_${index}`,
    title: b.title || 'Untitled',
    description: b.description || b.body || '',
    status: statusMap[b.status] || 'todo',
    priority: priorityMap[typeof b.priority === 'number' ? b.priority : 0] || 'medium',
    tags: [],
    parent_ids: [],
    child_ids: [],
    task_number: b.task_number,
    assignee_profile: b.assignee_profile || b.assignee,
    assignee_profiles: b.assignee_profiles ? b.assignee_profiles.split(',').map(s => s.trim()).filter(Boolean) : ((b.assignee_profile || b.assignee) ? [b.assignee_profile || b.assignee || ''] : undefined),
    created_at: unixToIso(b.created_at),
    updated_at: unixToIso(b.updated_at),
    order: index,
  }
}

export const useTasksStore = create<TasksStore>((set, get) => ({
  tasks: [],
  loading: false,
  error: null,
  animationTaskId: null,

  fetchFromBridge: async () => {
    set({ loading: true, error: null })
    try {
      const bridgeTasks = await fetchTasks()
      if (bridgeTasks.length > 0) {
        const tasks = bridgeTasks.map((b, i) => bridgeToTask(b, i))
        set({ tasks, loading: false })
      } else {
        set({ loading: false })
      }
    } catch (e: any) {
      set({ error: e.message, loading: false })
    }
  },

  createTask: async (partial) => {
    try {
      const taskId = await bridgeCreateTask(
        partial.title || 'Untitled',
        partial.assignee_profile || (partial.assignee_profiles?.[0]),
        partial.description,
        partial.assignee_profiles,
        partial.status,
      )
      if (taskId) {
        await get().fetchFromBridge()
        return taskId
      }
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
      const task: Task = {
        id, title: partial.title || 'Untitled', description: partial.description || '',
        status: partial.status || 'todo', priority: partial.priority || 'medium',
        tags: partial.tags || [], parent_ids: partial.parent_ids || [],
        child_ids: partial.child_ids || [],
        created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        order: get().tasks.filter(t => t.status === (partial.status || 'todo')).length,
        ...partial,
      }
      set((s) => ({ tasks: [...s.tasks, task] }))
      return id
    } catch {
      return null
    }
  },

  updateTask: async (id, updates) => {
    if (updates.title) {
      await updateTaskBridge(id, { title: updates.title, assignee_profile: updates.assignee_profile })
    }
    set((s) => ({
      tasks: s.tasks.map(t => t.id === id ? { ...t, ...updates, updated_at: new Date().toISOString() } : t)
    }))
  },

  deleteTask: async (id) => {
    await deleteTaskBridge(id)
    set((s) => ({ tasks: s.tasks.filter(t => t.id !== id) }))
  },

  archiveTask: async (id) => {
    const ok = await bridgeArchiveTask(id)
    if (ok) {
      set((s) => ({ tasks: s.tasks.filter(t => t.id !== id) }))
    }
    return ok
  },

  stopTask: async (id) => {
    const result = await bridgeStopTask(id)
    if (result.ok) {
      set((s) => ({
        tasks: s.tasks.map(t =>
          t.id === id ? { ...t, status: 'ready' as TaskStatus, updated_at: new Date().toISOString() } : t
        )
      }))
    }
    return result.ok
  },

  moveTask: async (id, status) => {
    if (status === 'done') {
      await bridgeCompleteTask(id)
    } else {
      // Persist non-done status changes to bridge's display_status
      await updateTaskBridge(id, { status })
    }
    set((s) => {
      const updated = s.tasks.map(t => {
        if (t.id !== id) return t
        const maxOrder = s.tasks.filter(x => x.status === status).length
        return { ...t, status, order: maxOrder, updated_at: new Date().toISOString() }
      })
      return { tasks: updated }
    })
  },

  reorderTask: (id, status, order) => set((s) => ({
    tasks: s.tasks.map(t => t.id === id ? { ...t, status, order, updated_at: new Date().toISOString() } : t)
  })),

  getTasksByStatus: (status) => {
    return get().tasks
      .filter(t => t.status === status)
      .sort((a, b) => a.order - b.order)
  },

  triggerAnim: (id) => {
    set({ animationTaskId: id })
    setTimeout(() => {
      set((s) => s.animationTaskId === id ? { animationTaskId: null } : {})
    }, 1200)
  },
}))
