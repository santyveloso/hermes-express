import { useState } from 'react'
import { Brain, ChevronDown, ChevronRight, Wrench } from 'lucide-react'

interface CollapsibleThoughtProps {
  thought: string
  defaultOpen?: boolean
  toolCallCount?: number
}

export default function CollapsibleThought({ thought, defaultOpen = true, toolCallCount }: CollapsibleThoughtProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen)

  return (
    <div className="mb-3 rounded-xl border border-[var(--border)] overflow-hidden bg-[var(--bg-tertiary)]/30">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-2 px-3 py-2 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-tertiary)]/50 transition-colors"
      >
        {isOpen ? (
          <ChevronDown className="w-3.5 h-3.5 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        )}
        <Brain className="w-3.5 h-3.5 shrink-0 text-purple-400" />
        <span className="font-medium">Thought</span>
        {toolCallCount !== undefined && toolCallCount > 0 && (
          <span className="flex items-center gap-1 ml-2 px-1.5 py-0.5 rounded-full bg-[var(--accent)]/10 text-[10px] text-[var(--accent)]">
            <Wrench className="w-2.5 h-2.5" />
            {toolCallCount} tool{toolCallCount !== 1 ? 's' : ''}
          </span>
        )}
        <span className="ml-auto text-[10px] opacity-50">
          {isOpen ? 'collapse' : 'expand'}
        </span>
      </button>
      {isOpen && (
        <div className="px-3 pb-3 text-xs text-[var(--text-secondary)] leading-relaxed border-t border-[var(--border)] pt-2.5 whitespace-pre-wrap">
          {thought}
        </div>
      )}
    </div>
  )
}
