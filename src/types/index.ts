export interface FootnoteItem {
  type: 'source' | 'action'
  tool: string       // e.g. 'memory', 'write_file'
  emoji: string      // e.g. '🧠', '✏️'
  label: string      // e.g. 'memory — Saved fact...'
  path?: string      // for write_file, clickable
  count?: number     // for grouped tool calls
}

export interface Message {
  role: 'user' | 'assistant' | 'system'
  content: string
  id?: string
  audioUrl?: string // blob URL for voice messages (playable in chat) — ephemeral, recreated on load
  audioData?: string // base64 audio data — persisted in localStorage survives refresh
  images?: string[] // base64 image data — displayed as thumbnails in chat
  thought?: string  // collapsible thinking/reasoning content (extracted from model response)
  toolCallCount?: number  // how many tool calls were made during this assistant response
  created_at?: string  // ISO timestamp for relative display
  footnoteItems?: FootnoteItem[]  // system footnotes: sources + actions from tool calls
}

export interface Session {
  id: string
  title: string
  created_at: string
  updated_at: string
  model?: string       // per-session model selection
  folderId?: string | null // optional local sidebar folder
  message_count?: number
  sortOrder?: number   // for manual reorder (0-based, maintained in localStorage)
}

export interface SessionFolder {
  id: string
  name: string
  created_at: string
  collapsed?: boolean
}

export interface StreamCallbacks {
  onToken: (token: string) => void
  onDone: (fullContent: string) => void
  signal?: AbortSignal
}

export interface StreamingState {
  isStreaming: boolean
  streamingContent: string
  abortController: AbortController | null
  streamingAssistantId: string | null
  thinkingSteps: ThinkingStep[]
  thoughtContent: string  // accumulated reasoning/thinking text
  toolPhaseContent: string  // content that arrived while tools were running (filtered from chat)
  activeToolCount: number  // tracks how many tools are currently running
  statusMessage: string  // dynamic thinking/status message shown while streaming
}

export interface ThinkingStep {
  id: string
  type: 'tool_call' | 'tool_result' | 'status'
  tool?: string
  emoji?: string
  label?: string
  toolCallId?: string
  status?: string
  content?: string
  timestamp: number
}

export function emptyStreamingState(): StreamingState {
  return {
    isStreaming: false,
    streamingContent: '',
    abortController: null,
    streamingAssistantId: null,
    thinkingSteps: [],
    thoughtContent: '',
    toolPhaseContent: '',
    activeToolCount: 0,
    statusMessage: '',
  }
}
