import { useState, useEffect, useCallback } from 'react'
import { fetchArchiveList, deleteArchiveTask, type TaskResult } from '../lib/bridge'
import { useToastStore } from '../stores/toastStore'
import { Archive, Search, Trash2, ArrowLeft, Calendar, Bot, ChevronLeft, ChevronRight, Loader2, FileText, CheckCircle2, ChevronDown } from 'lucide-react'

interface Props {
  onBack: () => void
}

export default function ArchivePage({ onBack }: Props) {
  const addToast = useToastStore(s => s.addToast)
  const [items, setItems] = useState<TaskResult[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const limit = 20

  const load = useCallback(async () => {
    setLoading(true)
    const data = await fetchArchiveList(page, limit, search)
    setItems(data.items)
    setTotal(data.total)
    setLoading(false)
  }, [page, search])

  useEffect(() => { load() }, [load])

  const handleDelete = async (taskId: string, title: string) => {
    if (!window.confirm(`Permanently delete "${title}"? This cannot be undone.`)) return
    const ok = await deleteArchiveTask(taskId)
    if (ok) {
      addToast('Task permanently deleted', 'success')
      if (expandedId === taskId) setExpandedId(null)
      load()
    } else {
      addToast('Failed to delete', 'error')
    }
  }

  const toggleExpand = (taskId: string) => {
    setExpandedId(prev => prev === taskId ? null : taskId)
  }

  const totalPages = Math.ceil(total / limit)

  return (
    <div className="h-full flex flex-col bg-[var(--bg-primary)]">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--border)] shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={onBack}
            className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)]">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-sm font-medium text-[var(--text-primary)] flex items-center gap-2">
            <Archive className="w-4 h-4" /> Archive
          </h1>
          <span className="text-[11px] text-[var(--text-muted)]">{total} tasks</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] px-2 py-1">
            <Search className="w-3 h-3 text-[var(--text-muted)]" />
            <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }}
              placeholder="Search archive..." className="w-32 bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none" />
          </div>
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto p-3">
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)]" />
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-[var(--text-muted)]">
            <Archive className="w-8 h-8 mb-2 opacity-30" />
            <p className="text-sm">No archived tasks</p>
            <p className="text-[11px] mt-1">Completed tasks can be archived from the detail panel</p>
          </div>
        ) : (
          <div className="space-y-1">
            {items.map((item) => {
              const isExpanded = expandedId === item.task_id
              const agentOutputs = Array.isArray(item.agent_outputs) ? item.agent_outputs : []
              const filesChanged = Array.isArray(item.files_changed) ? item.files_changed : []

              return (
                <div key={item.task_id}>
                  {/* Row */}
                  <button
                    onClick={() => toggleExpand(item.task_id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors group text-left ${isExpanded ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'}`}>
                    {/* Number */}
                    <span className="text-[11px] font-mono text-[var(--text-muted)] w-8 shrink-0">#{item.task_number}</span>

                    {/* Info */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm text-[var(--text-primary)] truncate">{item.title}</span>
                        <ChevronDown className={`w-3 h-3 text-[var(--text-muted)] shrink-0 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                      </div>
                      <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)] mt-0.5">
                        <Bot className="w-2.5 h-2.5" />
                        {agentOutputs.length} agent(s)
                        <Calendar className="w-2.5 h-2.5 ml-1" />
                        {item.archived_at ? new Date(item.archived_at).toLocaleDateString() : ''}
                      </div>
                    </div>

                    {/* Delete (hover) */}
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={(e) => e.stopPropagation()}>
                      <button onClick={() => handleDelete(item.task_id, item.title)}
                        className="p-1.5 rounded-lg hover:bg-[var(--danger)]/10 text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors"
                        title="Permanently delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </button>

                  {/* Expanded Detail */}
                  {isExpanded && (
                    <div className="ml-11 mr-3 mb-2 p-3 rounded-xl border border-[var(--border)] bg-[var(--bg-secondary)] space-y-3 animate-fade-in">
                      {/* Summary */}
                      {item.summary ? (
                        <div>
                          <h4 className="text-[11px] font-medium text-[var(--text-muted)] mb-1 flex items-center gap-1">
                            <FileText className="w-3 h-3" /> Summary
                          </h4>
                          <p className="text-sm text-[var(--text-secondary)] whitespace-pre-wrap">{item.summary}</p>
                        </div>
                      ) : (
                        <p className="text-xs text-[var(--text-muted)] italic">No summary recorded.</p>
                      )}

                      {/* Files Changed */}
                      {filesChanged.length > 0 && (
                        <div>
                          <h4 className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5">Files Changed</h4>
                          <div className="space-y-1">
                            {filesChanged.map((f, i) => (
                              <div key={i} className="flex items-center gap-2 text-xs text-[var(--text-secondary)] bg-[var(--bg-primary)] rounded-lg px-3 py-1.5">
                                <span className="flex-1 font-mono truncate">{f.path}</span>
                                {f.additions !== undefined && <span className="text-[var(--success)] shrink-0">+{f.additions}</span>}
                                {f.deletions !== undefined && <span className="text-[var(--danger)] shrink-0">-{f.deletions}</span>}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Changelog */}
                      {item.changelog && (
                        <div>
                          <h4 className="text-[11px] font-medium text-[var(--text-muted)] mb-1">Changelog</h4>
                          <pre className="text-xs text-[var(--text-secondary)] whitespace-pre-wrap font-mono leading-relaxed bg-[var(--bg-primary)] rounded-lg p-2 max-h-48 overflow-y-auto">{item.changelog}</pre>
                        </div>
                      )}

                      {/* Agent Outputs */}
                      {agentOutputs.length > 0 && (
                        <div>
                          <h4 className="text-[11px] font-medium text-[var(--text-muted)] mb-1.5 flex items-center gap-1">
                            <Bot className="w-3 h-3" /> Agent Outputs
                          </h4>
                          {agentOutputs.map((o, i) => (
                            <div key={i} className="bg-[var(--bg-primary)] rounded-xl border border-[var(--border)] p-3 mb-1.5">
                              <div className="flex items-center gap-1.5 mb-1">
                                <CheckCircle2 className="w-3 h-3 text-[var(--success)]" />
                                <span className="text-xs font-medium text-[var(--text-primary)]">{o.agent}</span>
                              </div>
                              {o.output ? (
                                <pre className="text-[11px] text-[var(--text-secondary)] whitespace-pre-wrap font-mono max-h-64 overflow-y-auto">{o.output}</pre>
                              ) : o.error ? (
                                <pre className="text-[11px] text-[var(--danger)] whitespace-pre-wrap font-mono max-h-64 overflow-y-auto">{o.error}</pre>
                              ) : (
                                <p className="text-[11px] text-[var(--text-muted)] italic">(no output)</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Dates */}
                      <div className="flex items-center gap-4 text-[10px] text-[var(--text-muted)] pt-1 border-t border-[var(--border)]">
                        <span>Created: {new Date(item.created_at).toLocaleString()}</span>
                        <span>Archived: {item.archived_at ? new Date(item.archived_at).toLocaleString() : ''}</span>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-2 border-t border-[var(--border)] shrink-0">
          <span className="text-[11px] text-[var(--text-muted)]">Page {page} of {totalPages}</span>
          <div className="flex items-center gap-1">
            <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] disabled:opacity-30">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}
              className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] disabled:opacity-30">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
