import { useRef, useEffect, useCallback, useState } from 'react'
import { useChatStore } from '../stores/chatStore'
import MessageBubble from './MessageBubble'
import ChatInput from './ChatInput'
import type { ViewType } from './SessionSidebar'
import { Upload, ChevronDown, Search, X, ChevronLeft, ChevronRight, MessageSquare } from 'lucide-react'
import EmptyState from './EmptyState'
import { t } from '../lib/i18n'

export default function ChatView({ micTrigger, onNavigate }: { micTrigger?: number; onNavigate?: (view: ViewType) => void }) {
  const activeSessionId = useChatStore(s => s.activeSessionId)
  const messagesBySession = useChatStore(s => s.messagesBySession)
  const streamingBySession = useChatStore(s => s.streamingBySession)
  const deleteMessage = useChatStore(s => s.deleteMessage)
  const regenerate = useChatStore(s => s.regenerate)
  const ss = activeSessionId ? streamingBySession[activeSessionId] : null
  const isStreaming = ss?.isStreaming ?? false
  const streamingContent = ss?.streamingContent ?? ''
  const thinkingSteps = ss?.thinkingSteps ?? []
  const statusMessage = ss?.statusMessage ?? ''

  const messages = activeSessionId ? messagesBySession[activeSessionId] || [] : []

  // Build thought content from streaming thinkingSteps (tool calls)
  const streamingThought = isStreaming && thinkingSteps.length > 0
    ? thinkingSteps
        .filter(s => s.type === 'tool_call' || s.type === 'tool_result')
        .map(s => {
          if (s.type === 'tool_call') return `${s.emoji || '🔧'} Running ${s.label || s.tool}...`
          if (s.type === 'tool_result') return `${s.emoji || '✅'} ${s.label || s.tool} completed`
          return ''
        })
        .filter(Boolean)
        .join('\n')
    : ''

  const messagesEndRef = useRef<HTMLDivElement>(null)
  const messagesContainerRef = useRef<HTMLDivElement>(null)
  const userScrolledAway = useRef(false)
  const [showScrollBtn, setShowScrollBtn] = useState(false)

  // In-session search
  const [showSearch, setShowSearch] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchActiveIdx, setSearchActiveIdx] = useState(0)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const messageRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  // Find matching messages
  const matchingIndices = searchQuery.trim()
    ? messages.reduce<number[]>((acc, msg, i) => {
        if (msg.content.toLowerCase().includes(searchQuery.toLowerCase())) acc.push(i)
        return acc
      }, [])
    : []

  const handleSearchNav = useCallback((dir: 'prev' | 'next') => {
    if (matchingIndices.length === 0) return
    const currentMatchIdx = matchingIndices.indexOf(searchActiveIdx)
    if (dir === 'next') {
      const next = (currentMatchIdx + 1) % matchingIndices.length
      setSearchActiveIdx(matchingIndices[next])
    } else {
      const prev = (currentMatchIdx - 1 + matchingIndices.length) % matchingIndices.length
      setSearchActiveIdx(matchingIndices[prev])
    }
  }, [matchingIndices, searchActiveIdx])

  // Scroll to active search match
  useEffect(() => {
    if (!showSearch || matchingIndices.length === 0) return
    if (userScrolledAway.current) return
    const matchId = messages[matchingIndices.indexOf(searchActiveIdx) >= 0 ? searchActiveIdx : matchingIndices[0]]?.id
    if (!matchId) return
    const el = messageRefs.current.get(matchId)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [searchActiveIdx, showSearch, matchingIndices])

  // Sync searchActiveIdx when matchingIndices changes (fix stale closure)
  useEffect(() => {
    if (!showSearch) return
    if (matchingIndices.length > 0) {
      if (!matchingIndices.includes(searchActiveIdx)) {
        setSearchActiveIdx(matchingIndices[0])
      }
    } else {
      setSearchActiveIdx(0)
    }
  }, [matchingIndices, showSearch])

  useEffect(() => {
    if (!userScrolledAway.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, streamingContent, thinkingSteps])

  const handleScroll = useCallback(() => {
    const el = messagesContainerRef.current
    if (!el) return
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight
    if (distFromBottom > 150) {
      userScrolledAway.current = true
      setShowScrollBtn(true)
    } else {
      userScrolledAway.current = false
      setShowScrollBtn(false)
    }
  }, [])

  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    userScrolledAway.current = false
    setShowScrollBtn(false)
  }, [])

  const [isDragOver, setIsDragOver] = useState(false)

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDragOver(false)
  }, [])

  // Keyboard shortcut: Ctrl+F / Cmd+F for in-session search
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const ctrl = e.ctrlKey || e.metaKey
      if (ctrl && e.key === 'f') {
        e.preventDefault()
        setShowSearch(s => {
          if (!s) {
            // Opening — reset
            setSearchQuery('')
            setSearchActiveIdx(0)
            setTimeout(() => searchInputRef.current?.focus(), 50)
          }
          return !s
        })
      }
      if (e.key === 'Escape' && showSearch) {
        setShowSearch(false)
        setSearchQuery('')
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [showSearch])

  // Focus search input when it appears
  useEffect(() => {
    if (showSearch) searchInputRef.current?.focus()
  }, [showSearch])

  const setMessageRef = useCallback((id: string, el: HTMLDivElement | null) => {
    if (el) messageRefs.current.set(id, el)
    else messageRefs.current.delete(id)
  }, [])

  return (
    <div
      className="flex flex-col h-full relative bg-[var(--theme-bg)]"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDragLeave}
    >
      {/* Drag overlay */}
      {isDragOver && (
        <div className="absolute inset-0 bg-[var(--accent)]/10 border-2 border-dashed border-[var(--accent)] rounded-lg z-10 flex items-center justify-center pointer-events-none">
          <div className="text-center">
            <Upload className="w-8 h-8 mx-auto text-[var(--accent)] mb-2" />
            <p className="text-sm text-[var(--accent)] font-medium">Drop files to attach</p>
          </div>
        </div>
      )}

      {/* In-session search bar */}
      {showSearch && activeSessionId && messages.length > 0 && (
        <div className="shrink-0 px-4 pt-2 pb-1">
          <div className="flex items-center gap-2 glass-panel rounded-xl px-3 py-1.5 border border-[var(--accent)]/30">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value)
              }}
              placeholder="Search in this chat..."
              className="flex-1 bg-transparent border-none outline-none text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
            />
            <span className="text-[10px] text-[var(--text-muted)] font-mono shrink-0">
              {searchQuery.trim() ? `${matchingIndices.indexOf(searchActiveIdx) + 1}/${matchingIndices.length}` : ''}
            </span>
            {matchingIndices.length > 0 && (
              <>
                <button onClick={() => handleSearchNav('prev')}
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  title="Previous match">
                  <ChevronLeft className="w-3 h-3" />
                </button>
                <button onClick={() => handleSearchNav('next')}
                  className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  title="Next match">
                  <ChevronRight className="w-3 h-3" />
                </button>
              </>
            )}
            <button onClick={() => { setShowSearch(false); setSearchQuery('') }}
              className="p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--danger)]"
              title="Close search">
              <X className="w-3 h-3" />
            </button>
          </div>
        </div>
      )}

      {/* Messages area */}
      <div
        ref={messagesContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 py-4 relative"
      >
        {/* Empty state: no session selected */}
        {!activeSessionId && messages.length === 0 && (
          <EmptyState
            icon={<MessageSquare className="w-7 h-7" />}
            title={t('chat_empty_title')}
            description={t('chat_empty_subtitle')}
            action={{
              label: t('chat_new'),
              onClick: () => {
                const state = useChatStore.getState()
                if (!state.activeSessionId) state.addSession()
              },
            }}
            examples={[
              {
                label: 'Help me brainstorm ideas for a new project',
                onClick: () => {
                  useChatStore.getState().send('Help me brainstorm ideas for a new project')
                },
              },
              {
                label: 'Write a Python script to analyze CSV data',
                onClick: () => {
                  useChatStore.getState().send('Write a Python script to analyze CSV data')
                },
              },
              {
                label: 'Summarize the latest developments in AI',
                onClick: () => {
                  useChatStore.getState().send('Summarize the latest developments in AI')
                },
              },
              {
                label: 'Draft a professional email',
                onClick: () => {
                  useChatStore.getState().send('Draft a professional email')
                },
              },
            ]}
          />
        )}

        {/* Empty session: ready to chat */}
        {activeSessionId && messages.length === 0 && (
          <EmptyState
            icon={<MessageSquare className="w-6 h-6" />}
            title={t('chat_empty_title')}
            description="Send a message or drop files to start. Or pick a suggestion below."
            examples={[
              {
                label: 'Explain quantum computing simply',
                onClick: () => useChatStore.getState().send('Explain quantum computing simply'),
              },
              {
                label: 'Create a weekly meal plan',
                onClick: () => useChatStore.getState().send('Create a weekly meal plan'),
              },
              {
                label: 'Analyze this code for bugs',
                onClick: () => useChatStore.getState().send('Analyze this code for bugs'),
              },
            ]}
          />
        )}

        {messages.map((msg, idx) => {
          // If this message is the current streaming placeholder, render it with live streaming content
          const isPlaceholder = isStreaming && msg.id === ss?.streamingAssistantId && msg.role === 'assistant'
          const isSearchMatch = showSearch && searchQuery.trim() && matchingIndices.includes(idx)
          const isActiveMatch = isSearchMatch && searchActiveIdx === idx
          return (
            <div key={msg.id} ref={(el) => setMessageRef(msg.id || '', el)}
              className={isSearchMatch ? `relative ${isActiveMatch ? 'ring-2 ring-[var(--accent)]/40 rounded-xl -mx-1 px-1' : 'opacity-70 hover:opacity-100 transition-opacity'}` : ''}>
              <MessageBubble
                role={msg.role}
                content={isPlaceholder ? streamingContent : msg.content}
                audioUrl={msg.audioUrl}
                audioData={msg.audioData}
                thought={isPlaceholder ? (streamingThought || msg.thought) : msg.thought}
                toolCallCount={msg.toolCallCount}
                isStreaming={isPlaceholder || undefined}
                created_at={msg.created_at}
                onDelete={activeSessionId && msg.id ? () => deleteMessage(activeSessionId, msg.id!) : undefined}
                onRegenerate={activeSessionId && msg.id && msg.role === 'assistant' ? () => regenerate(activeSessionId, msg.id!) : undefined}
              />
            </div>
          )
        })}

        {/* Dynamic thinking status indicator */}
        {isStreaming && statusMessage && !streamingContent && (
          <div className="flex items-center gap-2 px-4 py-3">
            <div className="flex gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
            <span className="text-xs text-[var(--text-muted)] italic animate-pulse">
              {statusMessage}
            </span>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Scroll to bottom */}
      {showScrollBtn && (
        <button
          onClick={scrollToBottom}
          className="absolute bottom-[120px] left-1/2 -translate-x-1/2 z-10 px-3 h-9 rounded-full glass-panel border-[var(--accent)]/30 text-[var(--accent)] hover:bg-[var(--accent)]/40 hover:scale-105 transition-all flex items-center gap-1.5 shadow-lg"
          title="Scroll to bottom"
        >
          <ChevronDown className="w-4 h-4" />
          <span className="text-xs font-medium">Scroll down</span>
        </button>
      )}

      {/* Input */}
      <ChatInput />
    </div>
  )
}
