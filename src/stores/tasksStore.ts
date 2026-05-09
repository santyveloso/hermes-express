import { create } from 'zustand'
import { type Task, type TaskStatus } from '../types/multiagent'
import { fetchTasks, createTask as bridgeCreateTask, completeTask as bridgeCompleteTask, updateTaskBridge, deleteTaskBridge, type BridgeTask } from '../lib/bridge'

interface TasksStore {
  tasks: Task[]
  loading: boolean
  error: string | null
  fetchFromBridge: () => Promise<void>
  createTask: (t: Partial<Task>) => Promise<string | null>
  updateTask: (id: string, updates: Partial<Task>) => void
  deleteTask: (id: string) => void
  moveTask: (id: string, status: TaskStatus) => Promise<void>
  reorderTask: (id: string, status: TaskStatus, order: number) => void
  getTasksByStatus: (status: TaskStatus) => Task[]
}

function bridgeToTask(b: BridgeTask, index: number): Task {
  const statusMap: Record<string, TaskStatus> = {
    todo: 'todo', pending: 'todo', ready: 'ready',
    in_progress: 'in_progress', review: 'review', done: 'done',
  }
  return {
    id: b.id || `t_${Date.now()}_${index}`,
    title: b.title || 'Untitled',
    description: b.description || '',
    status: statusMap[b.status] || 'todo',
    priority: (b.priority as any) || 'medium',
    tags: [],
    parent_ids: [],
    child_ids: [],
    assignee_profile: b.assignee_profile,
    created_at: b.created_at || new Date().toISOString(),
    updated_at: b.updated_at || new Date().toISOString(),
    order: index,
  }
}

export const useTasksStore = create<TasksStore>((set, get) => ({
  tasks: [],
  loading: false,
  error: null,

  fetchFromBridge: async () => {
    set({ loading: true, error: null })
    try {
      const bridgeTasks = await fetchTasks()
      if (bridgeTasks.length > 0) {
        const tasks = bridgeTasks.map(bridgeToTask)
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
        partial.assignee_profile
      )
      if (taskId) {
        // Refresh from bridge
        await get().fetchFromBridge()
        return taskId
      }
      // Fallback: local creation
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

  moveTask: async (id, status) => {
    if (status === 'done') {
      await bridgeCompleteTask(id)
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
}))
