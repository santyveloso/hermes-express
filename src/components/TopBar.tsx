import { useState } from 'react'
import type { ViewType } from './SessionSidebar'
import { useChatStore } from '../stores/chatStore'
import { useNotificationStore } from '../stores/notificationStore'

interface TopBarProps {
  activeView: ViewType
  viewTitle: string
  connected: boolean
  theme: string
  onCycleTheme: () => void
  onOpenSettings: () => void
  onOpenChangelog: () => void
  onNavigate?: (view: ViewType) => void
}

export default function TopBar({ activeView, viewTitle, connected, theme, onCycleTheme, onOpenSettings, onOpenChangelog, onNavigate }: TopBarProps) {
  const [showProfile, setShowProfile] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const sessions = useChatStore(s => s.sessions)
  const setActiveSession = useChatStore(s => s.setActiveSession)
  const { notifications, unreadCount, markRead, markAllRead, dismiss } = useNotificationStore()

  const themeIcons: Record<string, string> = {
    dark: 'dark_mode',
    light: 'light_mode',
    scifi: 'auto_awesome',
  }

  return (
    <header className="flex items-center justify-between px-5 h-14 bg-[var(--theme-glass)] backdrop-blur-xl border-b border-[var(--theme-glass-border)] shrink-0 z-30">
      {/* Left: view title + status pill */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 glass-panel rounded-full px-3 py-1">
          <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-[var(--theme-success)]' : 'bg-[var(--theme-danger)]'}`} />
          <span className="text-[11px] font-medium text-[var(--theme-muted)]">{viewTitle}</span>
        </div>
        {connected && (
          <span className="hidden sm:flex items-center gap-1.5 text-[10px] text-[var(--theme-muted)]">
            <span className="w-1 h-1 rounded-full bg-[var(--theme-success)]" />
            Session Active
          </span>
        )}
      </div>

      {/* Right: action buttons */}
      <div className="flex items-center gap-1">
        {/* Search - hidden on small screens */}
        <div className="hidden lg:flex relative">
          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-[14px] text-[var(--theme-muted)]">search</span>
          <input
            placeholder="Search sessions..."
            className="w-52 glass-recessed rounded-full py-1.5 pl-9 pr-4 text-xs text-[var(--theme-text)] placeholder:text-[var(--theme-muted)] outline-none focus:border-[var(--theme-accent)] transition-colors"
          />
        </div>

        {/* Notifications */}
        <div className="relative">
          <button
            onClick={() => { setShowNotifications(!showNotifications); setShowHistory(false) }}
            className="relative p-2 rounded-full text-[var(--theme-muted)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-accent-subtle)] transition-all duration-200 active:scale-90"
            title="Notifications"
          >
            <span className="material-symbols-outlined text-lg">notifications</span>
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--theme-danger)]" />
            )}
          </button>

          {showNotifications && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowNotifications(false)} />
              <div className="absolute right-0 top-10 z-50 glass-panel rounded-xl py-3 min-w-[280px] max-h-[400px] overflow-y-auto shadow-xl border border-[var(--theme-glass-border)]">
                <div className="flex items-center justify-between px-3 pb-2 border-b border-[var(--theme-glass-border)]">
                  <span className="text-xs font-semibold text-[var(--theme-text)]">Notifications</span>
                  {unreadCount > 0 && (
                    <button onClick={markAllRead} className="text-[10px] text-[var(--theme-accent)] hover:underline">
                      Mark all read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <div className="px-3 py-6 text-center">
                    <span className="material-symbols-outlined text-2xl text-[var(--theme-muted)] block mb-2">notifications_off</span>
                    <p className="text-xs text-[var(--theme-muted)]">No notifications</p>
                  </div>
                ) : (
                  <div className="py-1 space-y-0.5">
                    {notifications.slice(0, 20).map((n) => (
                      <div key={n.id}
                        className={`px-3 py-2 mx-1 rounded-lg transition-colors cursor-pointer ${
                          n.read ? 'opacity-60' : 'bg-[var(--theme-accent)]/5'
                        } hover:bg-[var(--theme-accent)]/10`}
                        onClick={() => markRead(n.id)}>
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--theme-text)]">{n.title}</span>
                          <button onClick={(e) => { e.stopPropagation(); dismiss(n.id) }}
                            className="text-[var(--theme-muted)] hover:text-[var(--theme-danger)] shrink-0">
                            <span className="material-symbols-outlined text-sm">close</span>
                          </button>
                        </div>
                        <p className="text-[10px] text-[var(--theme-muted)] mt-0.5 line-clamp-2">{n.message}</p>
                        <span className="text-[9px] text-[var(--theme-muted)] mt-1 block font-mono">
                          {new Date(n.created_at).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* History */}
        <div className="relative">
          <button
            onClick={() => { setShowHistory(!showHistory); setShowNotifications(false) }}
            className="p-2 rounded-full text-[var(--theme-muted)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-accent-subtle)] transition-all duration-200 active:scale-90"
            title="History"
          >
            <span className="material-symbols-outlined text-lg">history</span>
          </button>

          {showHistory && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowHistory(false)} />
              <div className="absolute right-0 top-10 z-50 glass-panel rounded-xl py-2 min-w-[220px] max-h-[300px] overflow-y-auto shadow-xl border border-[var(--theme-glass-border)]">
                <div className="px-3 pb-2 border-b border-[var(--theme-glass-border)]">
                  <span className="text-xs font-semibold text-[var(--theme-text)]">Recent Sessions</span>
                </div>
                {sessions.length === 0 ? (
                  <div className="px-3 py-6 text-center">
                    <span className="material-symbols-outlined text-2xl text-[var(--theme-muted)] block mb-2">history_toggle_off</span>
                    <p className="text-xs text-[var(--theme-muted)]">No recent sessions</p>
                  </div>
                ) : (
                  <div className="py-1">
                    {sessions.slice(-5).reverse().map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setActiveSession(s.id)
                          onNavigate?.('chat')
                          setShowHistory(false)
                        }}
                        className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--theme-text)] hover:bg-[var(--theme-accent-subtle)] transition-colors text-left"
                      >
                        <span className="material-symbols-outlined text-[16px] text-[var(--theme-muted)]">chat</span>
                        <span className="truncate">{s.title || 'New conversation'}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Changelog */}
        <button
          onClick={onOpenChangelog}
          className="p-2 rounded-full text-[var(--theme-muted)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-accent-subtle)] transition-all duration-200 active:scale-90"
          title="Changelog"
        >
          <span className="material-symbols-outlined text-lg">info</span>
        </button>

        {/* Settings */}
        <button
          onClick={onOpenSettings}
          className="p-2 rounded-full text-[var(--theme-muted)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-accent-subtle)] transition-all duration-200 active:scale-90"
          title="Settings"
        >
          <span className="material-symbols-outlined text-lg">settings</span>
        </button>

        {/* Theme toggle */}
        <button
          onClick={onCycleTheme}
          className="p-2 rounded-full text-[var(--theme-muted)] hover:text-[var(--theme-accent)] hover:bg-[var(--theme-accent-subtle)] transition-all duration-200 active:scale-90"
          title={`Theme: ${theme}`}
        >
          <span className="material-symbols-outlined text-lg">{themeIcons[theme] || 'dark_mode'}</span>
        </button>

        {/* User avatar */}
        <div className="relative ml-1">
          <button
            onClick={() => setShowProfile(!showProfile)}
            className="w-7 h-7 rounded-full overflow-hidden border-2 border-white/30 hover:scale-105 transition-transform cursor-pointer"
          >
            <div className="w-full h-full bg-gradient-to-br from-[var(--theme-accent)] to-[var(--theme-accent-hover)] flex items-center justify-center text-white text-xs font-medium">
              H
            </div>
          </button>

          {showProfile && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowProfile(false)} />
              <div className="absolute right-0 top-10 z-50 glass-panel rounded-xl py-2 min-w-[160px] shadow-xl border border-[var(--theme-glass-border)]">
                <button className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--theme-text)] hover:bg-[var(--theme-accent-subtle)] transition-colors">
                  <span className="material-symbols-outlined text-[16px]">person</span>
                  Profile
                </button>
                <button className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--theme-text)] hover:bg-[var(--theme-accent-subtle)] transition-colors">
                  <span className="material-symbols-outlined text-[16px]">settings</span>
                  Preferences
                </button>
                <hr className="border-[var(--theme-glass-border)] my-1" />
                <button className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--theme-danger)] hover:bg-[var(--theme-danger)]/10 transition-colors">
                  <span className="material-symbols-outlined text-[16px]">logout</span>
                  Sign Out
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  )
}
