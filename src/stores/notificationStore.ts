import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface Notification {
  id: string
  title: string
  message: string
  type: 'task_complete' | 'run_complete' | 'error' | 'info' | 'warning' | 'success'
  read: boolean
  created_at: string
  task_id?: string
}

interface NotificationStore {
  notifications: Notification[]
  unreadCount: number
  addNotification: (n: Omit<Notification, 'id' | 'read' | 'created_at'>) => void
  markRead: (id: string) => void
  markAllRead: () => void
  dismiss: (id: string) => void
}

export const useNotificationStore = create<NotificationStore>()(
  persist(
    (set, get) => ({
      notifications: [],
      unreadCount: 0,

      addNotification: (n) => {
        const notification: Notification = {
          ...n,
          id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          read: false,
          created_at: new Date().toISOString(),
        }
        set((s) => ({
          notifications: [notification, ...s.notifications].slice(0, 100),
          unreadCount: s.unreadCount + 1,
        }))
      },

      markRead: (id) => {
        set((s) => {
          const notifications = s.notifications.map((n) =>
            n.id === id ? { ...n, read: true } : n
          )
          return {
            notifications,
            unreadCount: notifications.filter((n) => !n.read).length,
          }
        })
      },

      markAllRead: () => {
        set((s) => ({
          notifications: s.notifications.map((n) => ({ ...n, read: true })),
          unreadCount: 0,
        }))
      },

      dismiss: (id) => {
        set((s) => {
          const notifications = s.notifications.filter((n) => n.id !== id)
          return {
            notifications,
            unreadCount: notifications.filter((n) => !n.read).length,
          }
        })
      },
    }),
    { name: 'hermes-notifications' }
  )
)
