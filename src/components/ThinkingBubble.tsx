import { useChatStore } from '../stores/chatStore'

export default function ThinkingBubble() {
  const activeSessionId = useChatStore(s => s.activeSessionId)
  const streamingBySession = useChatStore(s => s.streamingBySession)
  const ss = activeSessionId ? streamingBySession[activeSessionId] : null
  const isStreaming = ss?.isStreaming ?? false
  const streamingContent = ss?.streamingContent ?? ''
  const thinkingSteps = ss?.thinkingSteps ?? []

  // Hide if not streaming, or if content has started streaming
  if (!isStreaming) return null
  // Hide when text content starts arriving AND we have no active tool calls
  if (streamingContent && thinkingSteps.filter(s => s.type === 'tool_call').length === 0) return null

  return (
    <div className="flex justify-start mb-3">
      <div className="max-w-[80%] min-w-0">
        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--bg-tertiary)] border border-[var(--border)]">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[var(--accent)] opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-[var(--accent)]" />
          </span>
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            {thinkingSteps.length > 0 ? 'Thinking' : 'Hermes is thinking'}
          </span>
          <span className="flex items-center gap-0.5 ml-0.5">
            <span className="w-1 h-1 rounded-full bg-[var(--text-muted)] animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="w-1 h-1 rounded-full bg-[var(--text-muted)] animate-bounce" style={{ animationDelay: '150ms' }} />
            <span className="w-1 h-1 rounded-full bg-[var(--text-muted)] animate-bounce" style={{ animationDelay: '300ms' }} />
          </span>
        </div>
      </div>
    </div>
  )
}
