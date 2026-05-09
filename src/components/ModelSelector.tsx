import { useState, useEffect, useRef } from 'react'
import { useChatStore } from '../stores/chatStore'
import { fetchModelCatalog, type ModelCatalog } from '../lib/bridge'
import { ChevronDown, Search, Sparkles } from 'lucide-react'

const EMPTY_CATALOG: ModelCatalog = { providers: [], flat: [] }

export default function ModelSelector() {
  const [catalog, setCatalog] = useState<ModelCatalog>(EMPTY_CATALOG)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  const activeSessionId = useChatStore(s => s.activeSessionId)
  const sessions = useChatStore(s => s.sessions)
  const updateSessionModel = useChatStore(s => s.updateSessionModel)

  const currentModel = activeSessionId
    ? sessions.find(s => s.id === activeSessionId)?.model
    : null

  useEffect(() => {
    fetchModelCatalog().then(c => {
      console.debug('[ModelSelector] catalog loaded:', c.providers.length, 'providers,', c.flat.length, 'models')
      setCatalog(c)
      setLoading(false)
    }).catch((err) => {
      console.debug('[ModelSelector] catalog fetch failed:', err)
      setLoading(false)
    })
  }, [])

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [open])

  const selectModel = (model: string) => {
    if (activeSessionId) {
      updateSessionModel(activeSessionId, model)
    }
    setOpen(false)
    setQuery('')
  }

  const displayName = currentModel || catalog.flat[0]?.id || 'hermes-agent'
  const normalizedQuery = query.trim().toLowerCase()
  const filteredProviders = catalog.providers
    .map(group => ({
      ...group,
      models: group.models.filter(model => {
        if (!normalizedQuery) return true
        return model.id.toLowerCase().includes(normalizedQuery)
          || model.provider.toLowerCase().includes(normalizedQuery)
          || group.label.toLowerCase().includes(normalizedQuery)
      }),
    }))
    .filter(group => group.models.length > 0)

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        onClick={() => setOpen(!open)}
        disabled={!activeSessionId}
        className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[10px] font-mono text-[var(--text-muted)] hover:text-[var(--text-secondary)] hover:bg-white/50 dark:hover:bg-white/10 transition-colors disabled:opacity-40"
        title="Switch model"
      >
        <Sparkles className="w-3 h-3" />
        <span className="truncate max-w-[120px]">{displayName}</span>
        <ChevronDown className="w-2.5 h-2.5" />
      </button>

      {open && (
        <div className="absolute bottom-full mb-2 left-0 w-72 max-h-80 overflow-hidden rounded-xl glass-panel border border-[var(--border)] shadow-xl z-50 py-1">
          <div className="px-3 py-1.5 text-[10px] text-[var(--text-muted)] font-medium uppercase tracking-wider border-b border-[var(--border)]">
            Available Models
          </div>
          <div className="p-2 border-b border-[var(--border)]">
            <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1.5">
              <Search className="w-3 h-3 text-[var(--text-muted)]" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
                placeholder="Search GPT, Codex, OpenCode Go..."
                className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none"
              />
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto p-1 space-y-1">
            {loading ? (
              <div className="px-3 py-3 text-xs text-[var(--text-muted)] text-center">
                Loading models...
              </div>
            ) : filteredProviders.length === 0 ? (
              <div className="px-3 py-3 text-xs text-[var(--text-muted)] text-center">
                No models found
              </div>
            ) : (
              filteredProviders.map(group => (
                <div key={group.id}>
                  <div className="px-2 py-1 text-[9px] uppercase tracking-wider text-[var(--text-muted)]">
                    {group.label}
                  </div>
                  {group.models.map(model => (
                    <button
                      key={`${model.provider}:${model.id}`}
                      onClick={() => selectModel(model.id)}
                      className={`w-full text-left px-3 py-1.5 rounded-lg text-xs transition-colors ${
                        model.id === displayName
                          ? 'bg-[var(--accent-subtle)] text-[var(--accent)] font-medium'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="font-mono">{model.label || model.id}</span>
                      {model.provider !== 'compat' && (
                        <span className="ml-2 text-[9px] text-[var(--text-muted)]">{model.provider}</span>
                      )}
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
