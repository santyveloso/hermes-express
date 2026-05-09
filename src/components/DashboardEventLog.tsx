import { useState, useMemo, useEffect } from 'react'
import { fetchRecentEvents, type RecentEvent } from '../lib/appApi'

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

export default function DashboardEventLog() {
  const [entries, setEntries] = useState<LogEntry[]>([])
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    const load = async () => {
      const events = await fetchRecentEvents()
      const mapped: LogEntry[] = events.map((e: RecentEvent) => {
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

  const displayEntries = useMemo(() => {
    return showAll ? entries : entries.slice(0, 20)
  }, [entries, showAll])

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
          <span className="text-[10px] text-[var(--theme-muted)] font-mono">({entries.length} events)</span>
        </div>
        {entries.length > 20 && (
          <button onClick={() => setShowAll(!showAll)}
            className="px-2.5 py-1 rounded-full text-[10px] font-medium uppercase tracking-wider transition-all
              text-[var(--theme-accent)] border border-[var(--theme-accent)]/30 hover:bg-[var(--theme-accent)]/10">
            {showAll ? 'Show less' : 'Show all'}
          </button>
        )}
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
        {displayEntries.length === 0 && (
          <div className="px-5 py-8 text-center">
            <span className="material-symbols-outlined text-2xl text-[var(--theme-muted)] mb-2">event_note</span>
            <p className="text-xs text-[var(--theme-muted)]">No events yet. Run a chat to see activity here.</p>
          </div>
        )}
        {displayEntries.map((entry) => {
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
                {entry.session_id}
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
