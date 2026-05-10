import { useState, useMemo, useEffect } from 'react'
import { fetchRecentEvents, type RecentEvent } from '../lib/appApi'
import { useChatStore } from '../stores/chatStore'

interface LogEntry {
  id: string
  timestamp: string
  event_type: string
  session_id: string
  input: string
  summary: string
}

const EVENT_LABELS: Record<string, string> = {
  'message.delta': 'Streaming token',
  'tool.started': 'Tool call started',
  'tool.completed': 'Tool call completed',
  'reasoning.available': 'Reasoning step',
  'run.starting': 'Run queued',
  'run.started': 'Run started',
  'run.completed': 'Run completed',
  'run.failed': 'Run failed',
  'run.cancelled': 'Run cancelled',
  'run.error': 'Run error',
  'sse.fallback': 'SSE disconnected (polling)',
}

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'runs', label: 'Runs' },
  { id: 'errors', label: 'Errors' },
  { id: 'tools', label: 'Tools' },
  { id: 'reasoning', label: 'Thinking' },
]

export default function DashboardEventLog() {
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [showAll, setShowAll] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState('all')

  useEffect(() => {
    const load = async () => {
      const events = await fetchRecentEvents()
      const mapped: LogEntry[] = (events || []).map((e: RecentEvent) => {
        let summary = e.event_type
        try {
          const payload = JSON.parse(e.payload_json)
          if (payload.delta) summary = `"${payload.delta.slice(0, 80)}"`
          else if (payload.error) summary = payload.error
          else if (payload.output) summary = payload.output.slice(0, 80)
          else if (payload.input) summary = payload.input.slice(0, 80)
          else if (payload.preview) summary = payload.preview
          else if (payload.tool) summary = `${payload.tool}: ${payload.preview || 'running'}`
        } catch {}
        return {
          id: e.id,
          timestamp: e.created_at?.replace('T', ' ').replace('Z', '') || '—',
          event_type: EVENT_LABELS[e.event_type] || e.event_type,
          session_id: e.session_id?.slice(-8) || '—',
          input: e.input?.slice(0, 60) || '—',
          summary,
        }
      })
      setEntries(mapped)
    }
    load()
    const interval = setInterval(load, 10000)
    return () => clearInterval(interval)
  }, [])

  const filteredEntries = useMemo(() => {
    let result = entries

    // Filter by category
    if (activeFilter !== 'all') {
      result = result.filter(e => {
        const raw = e.event_type.toLowerCase()
        switch (activeFilter) {
          case 'runs': return raw.includes('run') || raw.includes('stream')
          case 'errors': return raw.includes('fail') || raw.includes('error') || raw.includes('cancel')
          case 'tools': return raw.includes('tool')
          case 'reasoning': return raw.includes('reasoning') || raw.includes('think')
          default: return true
        }
      })
    }

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      result = result.filter(e =>
        e.summary.toLowerCase().includes(q) ||
        e.event_type.toLowerCase().includes(q) ||
        e.session_id.toLowerCase().includes(q) ||
        e.input.toLowerCase().includes(q) ||
        e.timestamp.includes(q)
      )
    }

    return showAll ? result : result.slice(0, 30)
  }, [entries, showAll, searchQuery, activeFilter])

  // Error/warning summary
  const errorCount = useMemo(() => entries.filter(e =>
    e.event_type.includes('fail') || e.event_type.includes('error') || e.event_type.includes('cancel')
  ).length, [entries])
  const recentErrors = useMemo(() => entries
    .filter(e => e.event_type.includes('fail') || e.event_type.includes('error') || e.event_type.includes('cancel'))
    .slice(0, 3), [entries])

  return (
    <div className="lg:col-span-12 glass-card rounded-2xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--theme-glass-border)]"
        style={{ background: 'color-mix(in srgb, var(--theme-card) 30%, transparent)' }}>
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-lg text-[var(--theme-accent)]">list_alt</span>
          <span className="text-xs font-medium text-[var(--theme-muted)] uppercase tracking-wider">
            System Action Log
          </span>
          <span className="text-[10px] text-[var(--theme-muted)] font-mono">({filteredEntries.length} of {entries.length} events)</span>
          {errorCount > 0 && (
            <span className="text-[10px] font-mono text-[var(--theme-danger)] bg-[var(--theme-danger)]/10 px-2 py-0.5 rounded-full ml-1">
              {errorCount} error{errorCount !== 1 ? 's' : ''}
            </span>
          )}
        </div>
        {entries.length > 30 && (
          <button onClick={() => setShowAll(!showAll)}
            className="px-2.5 py-1 rounded-full text-[10px] font-medium uppercase tracking-wider transition-all
              text-[var(--theme-accent)] border border-[var(--theme-accent)]/30 hover:bg-[var(--theme-accent)]/10">
            {showAll ? 'Show less' : 'Show all'}
          </button>
        )}
      </div>

      {/* Recent errors summary */}
      {errorCount > 0 && (
        <div className="mx-5 mt-3 mb-1 p-3 rounded-xl border border-[var(--theme-danger)]/20 bg-[var(--theme-danger)]/5">
          <div className="flex items-center gap-2 mb-2">
            <span className="material-symbols-outlined text-sm text-[var(--theme-danger)]">warning</span>
            <span className="text-[11px] font-medium text-[var(--theme-danger)] uppercase tracking-wider">Recent Errors</span>
          </div>
          {recentErrors.map(e => (
            <div key={e.id} className="flex items-start gap-2 py-1 text-[10px]">
              <span className="text-[var(--theme-muted)] font-mono shrink-0 w-14">{e.timestamp.slice(5, 16)}</span>
              <span className="text-[var(--theme-text)] truncate">{e.summary}</span>
              <span className="text-[var(--theme-muted)] shrink-0 ml-auto">{e.event_type}</span>
            </div>
          ))}
          {errorCount > recentErrors.length && (
            <p className="text-[10px] text-[var(--theme-muted)] mt-1">+{errorCount - recentErrors.length} more errors — click Errors filter above</p>
          )}
        </div>
      )}

      {/* Search + Filter Bar */}
      <div className="flex items-center gap-3 px-5 py-3 border-b border-[var(--theme-glass-border)]"
        style={{ background: 'color-mix(in srgb, var(--theme-card) 15%, transparent)' }}>
        {/* Search */}
        <div className="flex-1 relative">
          <span className="material-symbols-outlined absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-[var(--theme-muted)]">search</span>
          <input
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search events..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--theme-panel)] border border-[var(--theme-border)] text-xs text-[var(--theme-text)] outline-none placeholder-[var(--theme-muted)] focus:border-[var(--theme-accent)] transition-colors"
          />
        </div>
        {/* Filter chips */}
        <div className="flex gap-1.5">
          {FILTERS.map(f => (
            <button key={f.id}
              onClick={() => setActiveFilter(f.id)}
              className={`px-2.5 py-1 rounded-full text-[10px] font-medium uppercase tracking-wider transition-all ${
                activeFilter === f.id
                  ? 'bg-[var(--theme-accent)] text-white'
                  : 'text-[var(--theme-muted)] border border-[var(--theme-border)] hover:border-[var(--theme-accent)]/30'
              }`}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div>
        {/* Column headers */}
        <div className="grid grid-cols-12 gap-3 px-5 py-2.5 border-b border-[var(--theme-glass-border)]"
          style={{ background: 'color-mix(in srgb, var(--theme-card) 15%, transparent)' }}>
          <div className="col-span-2 text-[10px] font-medium text-[var(--theme-muted)] uppercase tracking-widest">Time</div>
          <div className="col-span-2 text-[10px] font-medium text-[var(--theme-muted)] uppercase tracking-widest">Event</div>
          <div className="col-span-2 text-[10px] font-medium text-[var(--theme-muted)] uppercase tracking-widest">Session</div>
          <div className="col-span-6 text-[10px] font-medium text-[var(--theme-muted)] uppercase tracking-widest">Detail</div>
        </div>

        {/* Rows */}
        {filteredEntries.length === 0 && (
          <div className="px-5 py-8 text-center">
            <span className="material-symbols-outlined text-2xl text-[var(--theme-muted)] mb-2">event_note</span>
            <p className="text-xs text-[var(--theme-muted)]">
              {searchQuery || activeFilter !== 'all'
                ? 'No events match your filter or search. Try a different filter.'
                : 'No events yet. Run a chat to see activity here.'}
            </p>
          </div>
        )}
        {filteredEntries.map((entry) => {
          const isError = entry.event_type.includes('fail') || entry.event_type.includes('error') || entry.event_type.includes('cancel')
          const isRun = entry.event_type.includes('completed') || entry.event_type.includes('start')
          return (
            <div key={entry.id}
              className={`grid grid-cols-12 gap-3 px-5 py-2 border-b border-[var(--theme-glass-border)] transition-colors hover:bg-[var(--theme-card)]/30 ${
                isError ? 'bg-[var(--theme-danger)]/5' : isRun ? 'bg-[var(--theme-success)]/5' : ''
              }`}>
              <div className="col-span-2 text-[10px] font-mono text-[var(--theme-muted)] truncate">
                {entry.timestamp}
              </div>
              <div className="col-span-2 text-[10px] font-mono truncate"
                style={{
                  color: isError ? 'var(--theme-danger)' : isRun ? 'var(--theme-success)' : 'var(--theme-accent)',
                }}>
                {entry.event_type}
              </div>
              <div className="col-span-2 text-[10px] font-mono text-[var(--theme-muted)] truncate">
                {entry.session_id !== '—' ? (
                  <button
                    onClick={() => {
                      useChatStore.getState().setActiveSession(entry.session_id)
                      // Find the sidebar view by checking if there's a navigate function on window
                      const event = new CustomEvent('hermes-navigate', { detail: { view: 'chat' } })
                      window.dispatchEvent(event)
                    }}
                    className="hover:text-[var(--theme-accent)] underline decoration-dotted underline-offset-2"
                    title="Go to session">
                    {entry.session_id}
                  </button>
                ) : '—'}
              </div>
              <div className="col-span-6 text-[10px] text-[var(--theme-text)] truncate">
                {entry.summary}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
