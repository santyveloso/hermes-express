import { useState, useMemo } from 'react'
import { useChatStore } from '../stores/chatStore'
import { ChevronDown, Check, Loader2, Brain, FileText, Globe, Terminal, Code, MousePointer, Sparkles, Search } from 'lucide-react'
import type { ThinkingStep } from '../types'

// Map tool names to icons
function toolIcon(tool?: string) {
  if (!tool) return <Brain className="w-3.5 h-3.5" />
  const t = tool.toLowerCase()
  if (t.includes('read') || t.includes('file') || t.includes('search_files') || t.includes('write'))
    return <FileText className="w-3.5 h-3.5" />
  if (t.includes('search') || t.includes('web') || t.includes('fetch') || t.includes('curl') || t.includes('web_search'))
    return <Globe className="w-3.5 h-3.5" />
  if (t.includes('terminal') || t.includes('bash') || t.includes('shell') || t.includes('execute'))
    return <Terminal className="w-3.5 h-3.5" />
  if (t.includes('code') || t.includes('python') || t.includes('execute_code'))
    return <Code className="w-3.5 h-3.5" />
  if (t.includes('click') || t.includes('browser') || t.includes('navigate') || t.includes('mouse'))
    return <MousePointer className="w-3.5 h-3.5" />
  if (t.includes('vision') || t.includes('image') || t.includes('analyze'))
    return <Sparkles className="w-3.5 h-3.5" />
  if (t.includes('search_files') || t.includes('grep') || t.includes('find'))
    return <Search className="w-3.5 h-3.5" />
  return <Brain className="w-3.5 h-3.5" />
}

function ToolCallRow({ step }: { step: ThinkingStep }) {
  const isRunning = step.type === 'tool_call'
  const [showResult, setShowResult] = useState(false)

  return (
    <div className="flex items-start gap-2.5 px-3 py-2 border-b border-[var(--border)] last:border-b-0">
      <div className="flex-shrink-0 mt-0.5">
        <div className={`w-5 h-5 rounded flex items-center justify-center ${isRunning ? 'bg-[var(--accent)]/10' : 'bg-[var(--success)]/10'}`}>
          {isRunning ? (
            <Loader2 className="w-3 h-3 text-[var(--accent)] animate-spin" />
          ) : (
            <Check className="w-3 h-3 text-[var(--success)]" />
          )}
        </div>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-1">
          <span className="flex-shrink-0 opacity-70">{step.emoji || toolIcon(step.tool)}</span>
          <span className={`text-xs font-medium ${isRunning ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'}`}>
            {step.label || step.tool || 'Tool call'}
          </span>
          {isRunning && (
            <span className="text-[10px] text-[var(--text-muted)] animate-pulse ml-auto">running</span>
          )}
        </div>
        {step.content && (
          <div className="text-[11px] font-mono text-[var(--text-secondary)] bg-[var(--bg-primary)] rounded px-2 py-1.5 mb-1 whitespace-pre-wrap break-all leading-relaxed max-h-24 overflow-y-auto border border-[var(--border-subtle)]">
            {step.content.length > 300 ? step.content.slice(0, 300) + '...' : step.content}
          </div>
        )}
        {step.type === 'tool_result' && step.content && (
          <>
            <button
              onClick={() => setShowResult(!showResult)}
              className="flex items-center gap-1 text-[10px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
            >
              <ChevronDown className={`w-3 h-3 transition-transform ${showResult ? '' : '-rotate-90'}`} />
              {showResult ? 'Hide' : 'Show'} result
            </button>
            {showResult && (
              <div className="text-[11px] font-mono text-[var(--text-secondary)] bg-[var(--bg-primary)] rounded px-2 py-1.5 mt-1 whitespace-pre-wrap break-all leading-relaxed max-h-32 overflow-y-auto border border-[var(--border-subtle)]">
                {step.content.length > 1000 ? step.content.slice(0, 1000) + '...' : step.content}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}

export default function ToolCallGroup() {
  const activeSessionId = useChatStore(s => s.activeSessionId)
  const streamingBySession = useChatStore(s => s.streamingBySession)
  const thinkingSteps = activeSessionId ? streamingBySession[activeSessionId]?.thinkingSteps ?? [] : []
  const [expanded, setExpanded] = useState(true)

  const running = useMemo(() => thinkingSteps.filter(s => s.type === 'tool_call'), [thinkingSteps])
  const done = useMemo(() => thinkingSteps.filter(s => s.type === 'tool_result'), [thinkingSteps])

  if (thinkingSteps.length === 0) return null

  const uniqueTools = [...new Set(thinkingSteps.map(s => s.tool || s.label || '').filter(Boolean))]

  return (
    <div className="flex justify-start mb-3 group">
      <div className="max-w-[80%] min-w-0 w-full">
        <div className="border border-[var(--border)] rounded-xl overflow-hidden bg-[var(--bg-tertiary)]/50">
          {/* Header */}
          <button
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-2 w-full px-3 py-2 hover:bg-[var(--bg-hover)]/50 transition-colors"
          >
            {/* Tool icons row */}
            <div className="flex items-center -space-x-1">
              {uniqueTools.slice(0, 4).map((t, i) => (
                <div key={i} className="w-5 h-5 rounded flex items-center justify-center bg-[var(--bg-primary)] border border-[var(--border)] text-[10px]">
                  {toolIcon(t)}
                </div>
              ))}
              {uniqueTools.length > 4 && (
                <div className="w-5 h-5 rounded flex items-center justify-center bg-[var(--bg-primary)] border border-[var(--border)] text-[9px] text-[var(--text-muted)]">
                  +{uniqueTools.length - 4}
                </div>
              )}
            </div>
            <span className="text-xs text-[var(--text-secondary)] flex-1 text-left">
              <strong className="text-[var(--text-primary)]">{thinkingSteps.length}</strong> tool{thinkingSteps.length !== 1 ? 's' : ''} used
            </span>
            <span className="flex items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
              {running.length > 0 && (
                <>
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                  <span>{running.length} running</span>
                  {done.length > 0 && <span className="opacity-50">·</span>}
                </>
              )}
              {done.length > 0 && (
                <span className="text-[var(--success)]/80">{done.length} done</span>
              )}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-[var(--text-muted)] transition-transform duration-200 ${expanded ? '' : '-rotate-90'}`} />
          </button>

          {/* Expanded body */}
          {expanded && (
            <div className="border-t border-[var(--border)]">
              {thinkingSteps.map((step, i) => (
                <ToolCallRow key={step.id || i} step={step} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
