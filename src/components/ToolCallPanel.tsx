import { useState, useEffect, useRef } from 'react'
import { useChatStore } from '../stores/chatStore'
import { ChevronDown, ChevronRight, Check, Loader2, Brain, FileText, Globe, Terminal, Code, MousePointer, Sparkles } from 'lucide-react'

// Map tool names to appropriate icons
function toolIcon(tool?: string) {
  if (!tool) return <Brain className="w-3.5 h-3.5" />
  const t = tool.toLowerCase()
  if (t.includes('read') || t.includes('file') || t.includes('search_files') || t.includes('write'))
    return <FileText className="w-3.5 h-3.5" />
  if (t.includes('search') || t.includes('web') || t.includes('fetch') || t.includes('curl'))
    return <Globe className="w-3.5 h-3.5" />
  if (t.includes('terminal') || t.includes('bash') || t.includes('shell') || t.includes('execute'))
    return <Terminal className="w-3.5 h-3.5" />
  if (t.includes('code') || t.includes('python') || t.includes('execute_code'))
    return <Code className="w-3.5 h-3.5" />
  if (t.includes('click') || t.includes('browser') || t.includes('navigate') || t.includes('mouse'))
    return <MousePointer className="w-3.5 h-3.5" />
  if (t.includes('vision') || t.includes('image') || t.includes('analyze'))
    return <Sparkles className="w-3.5 h-3.5" />
  return <Brain className="w-3.5 h-3.5" />
}

function StepItem({ step }: { step: any }) {
  const isRunning = step.type === 'tool_call'

  return (
    <div className="flex items-start gap-2 py-1.5 px-2 rounded-lg hover:bg-[var(--bg-hover)] transition-colors">
      <div className="flex-shrink-0 mt-0.5">
        {isRunning ? (
          <Loader2 className="w-3.5 h-3.5 text-[var(--accent)] animate-spin" />
        ) : (
          <div className="w-3.5 h-3.5 rounded-full bg-[var(--success)]/20 flex items-center justify-center">
            <Check className="w-2.5 h-2.5 text-[var(--success)]" />
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5 min-w-0">
        <span className="flex-shrink-0 opacity-70">{step.emoji || toolIcon(step.tool)}</span>
        <span className={`text-xs truncate ${
          isRunning ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
        }`}>
          {step.label || step.tool || 'Thinking...'}
        </span>
        {isRunning && (
          <span className="text-[10px] text-[var(--text-muted)] animate-pulse">working</span>
        )}
      </div>
    </div>
  )
}

export default function ToolCallPanel() {
  const activeSessionId = useChatStore(s => s.activeSessionId)
  const streamingBySession = useChatStore(s => s.streamingBySession)
  const thinkingSteps = activeSessionId ? streamingBySession[activeSessionId]?.thinkingSteps ?? [] : []
  const [expanded, setExpanded] = useState(true)
  const stepsEndRef = useRef<HTMLDivElement>(null)

  // Auto-scroll when new steps arrive
  useEffect(() => {
    if (expanded && thinkingSteps.length > 0) {
      stepsEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [thinkingSteps.length, expanded])

  const runningCount = thinkingSteps.filter((s: any) => s.type === 'tool_call').length
  const doneCount = thinkingSteps.filter((s: any) => s.type === 'tool_result').length

  if (thinkingSteps.length === 0) return null

  return (
    <div className="flex justify-start mb-2">
      <div className="max-w-[80%] min-w-0 w-full">
        {/* Collapsible header */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-2 w-full px-3 py-1.5 rounded-t-xl bg-[var(--bg-tertiary)] border border-[var(--border)] hover:bg-[var(--bg-hover)] transition-colors group"
        >
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)] group-hover:text-[var(--text-primary)] transition-colors">
              Tool Calls
            </span>
            <span className="flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
              {runningCount > 0 && (
                <span className="flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
                  {runningCount} running
                </span>
              )}
              {runningCount > 0 && doneCount > 0 && <span>·</span>}
              {doneCount > 0 && <span>{doneCount} done</span>}
            </span>
          </div>
          <div className="ml-auto">
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
            )}
          </div>
        </button>

        {/* Expanded steps */}
        {expanded && (
          <div className="border-x border-b border-[var(--border)] rounded-b-xl bg-[var(--bg-tertiary)]/50 overflow-hidden">
            <div className="py-1 max-h-[240px] overflow-y-auto">
              {thinkingSteps.map((step: any, i: number) => (
                <StepItem key={step.id || i} step={step} />
              ))}
              <div ref={stepsEndRef} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
