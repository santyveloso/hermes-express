import { useEffect, useState } from 'react'
import { X, Keyboard } from 'lucide-react'

const SHORTCUTS = [
  { key: 'Ctrl+1', action: 'Chat' },
  { key: 'Ctrl+2', action: 'Task Board' },
  { key: 'Ctrl+3', action: 'Agent Pool' },
  { key: 'Ctrl+4', action: 'Swarm Debates' },
  { key: 'Ctrl+5', action: 'Cron Jobs' },
  { key: 'Ctrl+6', action: 'Vault Browser' },
  { key: 'Ctrl+7', action: 'Dashboard' },
  { key: 'Ctrl+8', action: 'Settings' },
  { key: 'Ctrl+B', action: 'Toggle sidebar' },
  { key: 'Ctrl+N', action: 'New chat' },
  { key: 'Ctrl+K', action: 'Search sessions' },
  { key: 'Shift+E', action: 'Emergency panel' },
  { key: '?', action: 'Show this guide' },
]

export default function ShortcutsGuide() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const tag = (e.target as HTMLElement)?.tagName
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
        e.preventDefault()
        setOpen((p) => !p)
      }
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  if (!open) return null

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[100]" onClick={() => setOpen(false)}>
      <div className="bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border)] p-5 w-[420px] max-h-[80vh] overflow-y-auto shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[var(--accent)]" />
            <h3 className="text-sm font-medium text-[var(--text-primary)]">Keyboard Shortcuts</h3>
          </div>
          <button onClick={() => setOpen(false)} className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-1">
          {SHORTCUTS.map((s) => (
            <div key={s.key} className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[var(--bg-hover)]">
              <span className="text-xs text-[var(--text-muted)]">{s.action}</span>
              <kbd className="px-2 py-0.5 rounded text-[10px] font-mono bg-[var(--bg-tertiary)] border border-[var(--border)] text-[var(--text-secondary)]">
                {s.key}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
