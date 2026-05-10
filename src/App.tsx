import { useEffect, useState, useCallback, useRef, type ErrorInfo } from 'react'
import { healthCheck } from './lib/api'
import { useChatStore } from './stores/chatStore'
import { useSettingsStore } from './stores/settingsStore'
import { AnimatePresence } from 'framer-motion'
import SessionSidebar from './components/SessionSidebar'
import ResizableHandle from './components/ResizableHandle'
import TopBar from './components/TopBar'
import type { ViewType } from './components/SessionSidebar'
import ChatView from './components/ChatView'
import HomePage from './components/HomePage'
import VaultBrowser from './components/VaultBrowser'
import Dashboard from './components/Dashboard'
import AgentPool from './components/AgentPool'
import TaskBoard from './components/TaskBoard'
import ArchivePage from './components/ArchivePage'
import CronJobs from './components/CronJobs'
import SwarmView from './components/SwarmView'
import SettingsPanel from './components/SettingsPanel'
import EmergencyPanel from './components/EmergencyPanel'
import I18nProvider from './components/I18nProvider'
import ChangeLog from './components/ChangeLog'
import ErrorBoundary from './components/ErrorBoundary'
import ToastContainer from './components/ToastContainer'
import OfflineBanner from './components/OfflineBanner'
import ShortcutsGuide from './components/ShortcutsGuide'
import { WifiOff, Mic, AlertTriangle } from 'lucide-react'

function ErrorBoundaryFallback({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="h-full flex items-center justify-center bg-[var(--bg-primary)] p-8">
      <div className="text-center space-y-3 max-w-md">
        <div className="text-4xl">💥</div>
        <h2 className="text-lg font-medium text-[var(--danger)]">Something went wrong</h2>
        <p className="text-sm text-[var(--text-muted)] font-mono break-all">{error.message}</p>
        <button onClick={reset} className="px-4 py-2 bg-[var(--accent)] text-white rounded-lg text-sm hover:bg-[var(--accent-hover)] transition-colors">
          Reload
        </button>
      </div>
    </div>
  )
}

export default function App() {
  const [connected, setConnected] = useState<boolean | null>(null)
  const { settings: appSettings, updateSettings: updateAppSettings } = useSettingsStore()
  const [theme, setTheme] = useState<'dark' | 'light' | 'scifi'>(appSettings.theme)
  const [error, setError] = useState<Error | null>(null)
  const [activeView, setActiveView] = useState<ViewType>(() => {
    const saved = typeof window !== 'undefined' ? localStorage.getItem('hermes-active-view') : null
    return (saved && ['home','chat','vault','dashboard','tasks','agents','swarm','cron','settings','archive'].includes(saved)) ? saved as ViewType : 'home'
  })
  const [showEmergency, setShowEmergency] = useState(false)
  const [showChangelog, setShowChangelog] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [sidebarWidth, setSidebarWidth] = useState(256)
  const [micTrigger, setMicTrigger] = useState(0)
  const [vaultFilePath, setVaultFilePath] = useState<string | null>(null)

  // Persist active view across reloads
  useEffect(() => {
    try { localStorage.setItem('hermes-active-view', activeView) } catch {}
  }, [activeView])

  // Listen for cross-component navigation events
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail
      if (detail?.view) setActiveView(detail.view)
      if (detail?.filePath && detail.view === 'vault') {
        setVaultFilePath(detail.filePath)
      } else if (detail?.view && detail.view !== 'vault') {
        setVaultFilePath(null)
      }
    }
    window.addEventListener('hermes-navigate', handler)
    return () => window.removeEventListener('hermes-navigate', handler)
  }, [])
  const { send, sessions } = useChatStore()

  useEffect(() => {
    void useChatStore.getState().hydrateFromBridge()
  }, [])

  useEffect(() => {
    const check = async () => {
      try {
        const ok = await healthCheck()
        setConnected(ok)
      } catch {
        setConnected(false)
      }
    }
    check()
    const interval = setInterval(check, 15000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  const handleSendToChat = useCallback((text: string) => {
    const state = useChatStore.getState()
    if (!state.activeSessionId) state.addSession()
    send(text)
    setActiveView('chat')
  }, [send])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey
      if (!ctrl) return
      switch (e.key) {
        case '1': e.preventDefault(); setActiveView('home'); break
        case '2': e.preventDefault(); setActiveView('tasks'); break
        case '3': e.preventDefault(); setActiveView('agents'); break
        case '4': e.preventDefault(); setActiveView('swarm'); break
        case '5': e.preventDefault(); setActiveView('cron'); break
        case '6': e.preventDefault(); setActiveView('vault'); break
        case '7': e.preventDefault(); setActiveView('dashboard'); break
        case '8': e.preventDefault(); setActiveView('settings'); break
        case 'b': case 'B': e.preventDefault(); setSidebarCollapsed((c) => !c); break
        case 'n': case 'N': e.preventDefault(); handleSendToChat(''); break
        case 'k': case 'K': e.preventDefault(); document.querySelector<HTMLInputElement>('[placeholder*="Search"]')?.focus(); break
      }
      if (e.key === 'E' && e.shiftKey) {
        e.preventDefault(); setShowEmergency(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [handleSendToChat])

  const cycleTheme = () => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : t === 'light' ? 'scifi' : 'dark'
      updateAppSettings({ theme: next })
      return next
    })
  }

  const handleFooterMic = useCallback(() => {
    setActiveView('chat')
    setMicTrigger((n) => n + 1)
  }, [])

  const viewTitle: Record<ViewType, string> = {
    home: 'Home', chat: 'Chat', vault: 'Obsidian Vault', dashboard: 'Insights',
    tasks: 'Task Board', agents: 'Team', swarm: 'Swarm Debates', cron: 'Automation', settings: 'Settings',
    archive: 'Archive',
  }

  if (error) return <ErrorBoundaryFallback error={error} reset={() => setError(null)} />

  if (connected === null) {
    return (
      <div className="h-full flex items-center justify-center bg-[var(--bg-primary)]">
        <div className="text-center space-y-3">
          <div className="animate-pulse text-5xl text-[var(--accent)]">⚕</div>
          <p className="text-sm text-[var(--text-muted)]">Connecting to Hermes Agent...</p>
        </div>
      </div>
    )
  }

  if (!connected) {
    return (
      <div className="h-full flex items-center justify-center bg-[var(--bg-primary)] p-8">
        <div className="text-center space-y-3 max-w-md">
          <WifiOff className="w-10 h-10 mx-auto text-[var(--danger)]" />
          <h2 className="text-lg font-medium text-[var(--text-primary)]">Cannot Connect</h2>
          <p className="text-sm text-[var(--text-muted)]">
            Make sure the Hermes API server is running at <code className="text-[var(--accent)]">localhost:8642</code>
          </p>
          <p className="text-xs text-[var(--text-muted)]">
            Run <code className="text-[var(--accent)]">hermes gateway run</code> in WSL to start it.
          </p>
        </div>
      </div>
    )
  }

  return (
    <I18nProvider>
    <OfflineBanner />
    <div className="h-full flex">
      <SessionSidebar activeView={activeView} onViewChange={setActiveView} onSendToChat={handleSendToChat}
        collapsed={sidebarCollapsed} onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        sidebarWidth={sidebarWidth} />
      <ResizableHandle direction="horizontal" onResize={(delta) => setSidebarWidth((w) => Math.max(160, Math.min(400, w + delta)))} />
      <div className="flex-1 flex flex-col min-w-0">
        {/* TopBar */}
        <TopBar
          activeView={activeView}
          viewTitle={viewTitle[activeView]}
          connected={connected ?? false}
          theme={theme}
          onCycleTheme={cycleTheme}
          onOpenSettings={() => setActiveView('settings')}
          onOpenChangelog={() => setShowChangelog(true)}
        />

        {/* Main content */}
        <div className="flex-1 overflow-hidden relative">
          <div className={`absolute inset-0 ${
            activeView === 'home' ? '' : 'invisible pointer-events-none'
          }`}>
            <HomePage onNavigate={(v) => setActiveView(v as any)} onCreateTask={() => { setActiveView('tasks') }} />
          </div>
          <div className={`absolute inset-0 ${
            activeView === 'chat' ? '' : 'invisible pointer-events-none'
          }`}>
            <ChatView micTrigger={micTrigger} onNavigate={setActiveView} />
          </div>
          {activeView === 'vault' && <ErrorBoundary label="Vault browser error"><VaultBrowser initialFilePath={vaultFilePath} onFileOpened={() => setVaultFilePath(null)} /></ErrorBoundary>}
          {activeView === 'dashboard' && <ErrorBoundary label="Dashboard error"><Dashboard /></ErrorBoundary>}
          {activeView === 'tasks' && <ErrorBoundary label="Task board error"><TaskBoard onNavigate={setActiveView} /></ErrorBoundary>}
          {activeView === 'agents' && <ErrorBoundary label="Agent pool error"><AgentPool /></ErrorBoundary>}
          {activeView === 'swarm' && <ErrorBoundary label="Swarm view error"><SwarmView /></ErrorBoundary>}
          {activeView === 'cron' && <ErrorBoundary label="Cron jobs error"><CronJobs /></ErrorBoundary>}
          {activeView === 'settings' && <ErrorBoundary label="Settings error"><SettingsPanel /></ErrorBoundary>}
          {activeView === 'archive' && <ErrorBoundary label="Archive error"><ArchivePage onBack={() => setActiveView('tasks')} /></ErrorBoundary>}
        </div>

        {/* Status bar footer */}
        <div className="relative shrink-0">
          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[var(--border)] to-transparent opacity-60" />
          <div className="bg-[var(--bg-secondary)]/80 backdrop-blur-sm px-3 py-1.5 flex items-center gap-3">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-[var(--success)]' : 'bg-[var(--danger)]'}`} />
              <span className="text-[10px] text-[var(--text-muted)] truncate font-medium font-mono">{sessions.length} session{sessions.length !== 1 ? 's' : ''}</span>
            </div>
            <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
              <span className="font-mono">:8642</span>
            </div>
            <div className="flex items-center gap-0.5">
              <button onClick={handleFooterMic}
                className="p-1 rounded-lg hover:bg-[var(--theme-card)] text-[var(--theme-muted)] hover:text-[var(--theme-text)] transition-colors"
                title="Voice input">
                <Mic className="w-3 h-3" />
              </button>
              <button onClick={() => setShowEmergency(true)}
                className="p-1 rounded-lg hover:bg-[var(--theme-danger)]/10 text-[var(--theme-danger)] transition-colors"
                title="Emergency controls">
                <AlertTriangle className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {showEmergency && <EmergencyPanel onClose={() => setShowEmergency(false)} />}
      {showChangelog && <ChangeLog onClose={() => setShowChangelog(false)} />}
      <ToastContainer />
      <ShortcutsGuide />
    </div>
    </I18nProvider>
  )
}
