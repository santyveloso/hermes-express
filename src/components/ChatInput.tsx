import { useState, useRef, useCallback, useEffect } from 'react'
import { Send, Square, Paperclip, Mic, MicOff, File, X, Loader2 } from 'lucide-react'
import { useChatStore } from '../stores/chatStore'
import ModelSelector from './ModelSelector'
import { AudioCapture, SpeechToText, isSpeechSupported, transcribeWithBridge, transcribeWithWhisper } from '../lib/audio'
import { blobToBase64 } from '../lib/audio-persist'
import { t } from '../lib/i18n'
import { useSettingsStore } from '../stores/settingsStore'

interface PendingFile {
  name: string
  size: number
  type: string
  dataUrl?: string // base64 data URL for image preview
}

export default function ChatInput() {
  const activeSessionId = useChatStore(s => s.activeSessionId)
  const { settings } = useSettingsStore()
  const streamingBySession = useChatStore(s => s.streamingBySession)
  const send = useChatStore(s => s.send)
  const stopStreaming = useChatStore(s => s.stopStreaming)
  const isStreaming = activeSessionId ? streamingBySession[activeSessionId]?.isStreaming ?? false : false

  const [input, setInput] = useState('')
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([])
  const [isDragOver, setIsDragOver] = useState(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Persist draft across page reloads (per-session storage)
  const draftKey = activeSessionId ? `chat-draft-${activeSessionId}` : null
  useEffect(() => {
    if (draftKey) {
      try {
        const saved = localStorage.getItem(draftKey)
        if (saved) setInput(saved)
      } catch {}
    }
  }, [draftKey])

  // Save draft on every change (debounced via the onChange handler)
  const saveDraft = useCallback((text: string) => {
    if (draftKey) {
      try { localStorage.setItem(draftKey, text) } catch {}
    }
  }, [draftKey])

  const clearDraft = useCallback(() => {
    if (draftKey) {
      try { localStorage.removeItem(draftKey) } catch {}
    }
  }, [draftKey])

  // Recording state
  const [isRecording, setIsRecording] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [recordingDuration, setRecordingDuration] = useState(0)
  const [recordingError, setRecordingError] = useState<string | null>(null)
  const captureRef = useRef<AudioCapture | null>(null)
  const sttRef = useRef<SpeechToText | null>(null)
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const startTimeRef = useRef(0)
  const transcribedTextRef = useRef('')

  const handleSend = () => {
    if ((!input.trim() && pendingFiles.length === 0)) return
    let text = input.trim()
    const images: string[] = []
    const attachments: string[] = []
    for (const f of pendingFiles) {
      if (f.dataUrl) {
        images.push(f.dataUrl)
      } else {
        attachments.push(`[Attached: ${f.name} (${(f.size / 1024).toFixed(1)}KB)]`)
      }
    }
    if (attachments.length > 0) {
      const fileInfo = attachments.join('\n')
      text = text ? `${fileInfo}\n\n${text}` : fileInfo
    }
    if (isStreaming) {
      stopStreaming()
      setTimeout(() => send(text, { images }), 100)
    } else {
      send(text, { images })
    }
    setInput('')
    clearDraft()
    setPendingFiles([])
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const autoResize = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 200) + 'px'
  }

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    const newFiles: PendingFile[] = await Promise.all(
      files.map(async (f) => {
        const entry: PendingFile = {
          name: f.name,
          size: f.size,
          type: f.type,
        }
        // Read images as base64 for preview + sending
        if (f.type.startsWith('image/')) {
          try {
            const buf = await f.arrayBuffer()
            const base64 = btoa(new Uint8Array(buf).reduce((d, b) => d + String.fromCharCode(b), ''))
            entry.dataUrl = `data:${f.type};base64,${base64}`
          } catch { /* silent — preview not critical */ }
        }
        return entry
      })
    )
    setPendingFiles((prev) => [...prev, ...newFiles].slice(0, 5))
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const removeFile = (index: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index))
  }

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  const handleSpeechResult = useCallback((text: string, isFinal: boolean) => {
    if (isFinal) {
      transcribedTextRef.current += ' ' + text
    } else {
      transcribedTextRef.current = text
    }
  }, [])

  const handleSpeechError = useCallback((err: string) => {
    setRecordingError(err)
  }, [])

  const startRecording = useCallback(async () => {
    setRecordingError(null)
    setRecordingDuration(0)
    transcribedTextRef.current = ''
    setIsRecording(true)
    startTimeRef.current = Date.now()

    captureRef.current = new AudioCapture()
    await captureRef.current.startRecording()

    if (isSpeechSupported()) {
      sttRef.current = new SpeechToText(handleSpeechResult, handleSpeechError)
      sttRef.current.start(settings.voiceLang)
    }

    durationIntervalRef.current = setInterval(() => {
      setRecordingDuration(Math.floor((Date.now() - startTimeRef.current) / 1000))
    }, 1000)
  }, [handleSpeechResult, handleSpeechError])

  const stopRecording = useCallback(async () => {
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
      durationIntervalRef.current = null
    }
    setIsRecording(false)
    setIsTranscribing(true)

    const speechText = transcribedTextRef.current.trim()
    if (sttRef.current) {
      sttRef.current.stop()
      sttRef.current = null
    }

    let apiText = ''
    let audioUrl = ''
    let audioData = ''
    if (captureRef.current) {
      const blob = await captureRef.current.stopRecording()
      captureRef.current = null
      if (blob) {
        audioUrl = URL.createObjectURL(blob)
        audioData = await blobToBase64(blob)
        try {
          apiText = await transcribeWithBridge(blob)
        } catch (e) {
          console.warn('Local Whisper failed, trying OpenAI Whisper:', e)
          const whisperKey = import.meta.env.VITE_OPENAI_API_KEY
          if (whisperKey) {
            try {
              apiText = await transcribeWithWhisper(blob, whisperKey)
            } catch (e2) {
              console.warn('OpenAI Whisper also failed, falling back to Web Speech:', e2)
            }
          }
        }
      }
    }

    const finalText = apiText || speechText
    if (finalText) {
      send(finalText, { audioUrl, audioData })
    } else if (!isSpeechSupported()) {
      setRecordingError('Speech recognition not supported in this browser. Try Chrome or Edge, or set VITE_OPENAI_API_KEY in .env for Whisper transcription.')
    } else {
      setRecordingError('Could not transcribe audio — no speech detected. Try speaking louder or closer to the mic, or set VITE_OPENAI_API_KEY in .env for Whisper API transcription.')
    }

    setIsTranscribing(false)
    setRecordingDuration(0)
    transcribedTextRef.current = ''
  }, [send])

  const cancelRecording = useCallback(async () => {
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
      durationIntervalRef.current = null
    }
    if (sttRef.current) {
      sttRef.current.stop()
      sttRef.current = null
    }
    if (captureRef.current) {
      try {
        const blob = await captureRef.current.stopRecording()
        if (blob) URL.revokeObjectURL(URL.createObjectURL(blob))
      } catch { /* ignore */ }
      captureRef.current = null
    }
    setIsRecording(false)
    setIsTranscribing(false)
    setRecordingDuration(0)
    setRecordingError(null)
    transcribedTextRef.current = ''
  }, [])

  const showSuggestions = input.length === 0 && !isRecording && !isStreaming
  const showSlashMenu = !isRecording && input.startsWith('/') && !isStreaming
  const slashFilter = showSlashMenu ? input.slice(1).split(' ')[0].toLowerCase() : ''

  const handleSuggestionClick = useCallback((text: string) => {
    send(text)
    setInput('')
    clearDraft()
    if (textareaRef.current) textareaRef.current.style.height = 'auto'
  }, [send, clearDraft])

  const toggleRecording = useCallback(async () => {
    if (isRecording || isTranscribing) {
      await stopRecording()
    } else {
      await startRecording()
    }
  }, [isRecording, isTranscribing, startRecording, stopRecording])

  useEffect(() => {
    return () => {
      if (durationIntervalRef.current) clearInterval(durationIntervalRef.current)
      if (captureRef.current) captureRef.current.destroy()
      if (sttRef.current) sttRef.current.destroy()
    }
  }, [])

  return (
    <div className="px-4 py-3 bg-gradient-to-t from-[var(--theme-bg)] via-[var(--theme-bg)] to-transparent">
      {/* File chips */}
      {pendingFiles.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-2">
          {pendingFiles.map((file, i) => (
            <div key={i} className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl glass-card text-xs text-[var(--text-secondary)]">
              {file.dataUrl ? (
                <img src={file.dataUrl} alt={file.name} className="w-6 h-6 rounded object-cover shrink-0" />
              ) : (
                <File className="w-3 h-3 text-[var(--accent)] shrink-0" />
              )}
              <span className="truncate max-w-[100px]">{file.name}</span>
              <span className="text-[10px] text-[var(--text-muted)]">({(file.size / 1024).toFixed(1)}KB)</span>
              <button
                onClick={() => removeFile(i)}
                className="p-0.5 rounded hover:text-[var(--danger)] hover:bg-[var(--danger)]/10 transition-colors ml-0.5"
                title="Remove file"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={`flex items-end gap-2 rounded-xl border px-3 py-2 transition-all ${
        isRecording
          ? 'bg-[var(--danger)]/10 border-[var(--danger)]'
          : 'glass-panel border-white/30 dark:border-white/10 shadow-lg shadow-primary/5'
      }`}>
        {/* Attach file */}
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={isRecording || isTranscribing}
          className={`p-1.5 rounded-lg transition-colors ${
            isRecording
              ? 'text-[var(--danger)]/50'
              : 'hover:bg-white/50 dark:hover:bg-white/10 text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
          }`}
          title="Attach file"
        >
          <Paperclip className="w-4 h-4" />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleFileSelect}
        />

        {/* Model selector */}
        <ModelSelector />

        {/* Mic button */}
        {isTranscribing ? (
          <div className="p-1.5 rounded-lg text-[var(--accent)]">
            <Loader2 className="w-4 h-4 animate-spin" />
          </div>
        ) : (
          <button
            onClick={toggleRecording}
            className={`p-1.5 rounded-lg transition-colors ${
              isRecording
                ? 'recording-pulse bg-[var(--danger)] text-white'
                : 'hover:bg-white/50 dark:hover:bg-white/10 text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
            }`}
            title={isRecording ? 'Stop recording' : 'Voice input'}
          >
            {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
        )}

        {/* Recording indicator */}
        {isRecording && (
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div className="recording-wave flex items-end gap-[2px] h-5">
              {[...Array(7)].map((_, i) => (
                <span key={i} className="w-[3px] bg-[var(--danger)] rounded-full" />
              ))}
            </div>
            <span className="text-xs font-mono text-[var(--danger)] shrink-0">
              {formatDuration(recordingDuration)}
            </span>
            <span className="text-[10px] text-[var(--danger)]/70 hidden sm:inline truncate">
              Tap mic again to stop
            </span>
          </div>
        )}

        {/* Recording error */}
        {recordingError && !isRecording && (
          <span className="text-[10px] text-[var(--danger)] flex-1 truncate">{recordingError}</span>
        )}

        {/* Text input */}
        {!isRecording && (
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => {
              const val = e.target.value
              setInput(val)
              saveDraft(val)
              autoResize(e.target)
            }}
            onKeyDown={handleKeyDown}
            placeholder="Message Hermes... (or drop files here)"
            rows={1}
            className="flex-1 bg-transparent border-none outline-none text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] resize-none max-h-[200px] py-1 font-sans"
          />
        )}

        {/* Send / Stop / Cancel buttons */}
        {isRecording ? (
          <>
            <button
              onClick={toggleRecording}
              className="px-2 py-1.5 rounded-lg bg-[var(--danger)] text-white hover:opacity-80 transition-opacity text-xs font-medium flex items-center gap-1"
              title="Stop and send"
            >
              <Square className="w-3.5 h-3.5" /> Send
            </button>
            <button
              onClick={cancelRecording}
              className="p-1.5 rounded-lg bg-[var(--bg-secondary)] text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger)]/10 transition-colors"
              title="Cancel recording"
            >
              <X className="w-4 h-4" />
            </button>
          </>
        ) : isStreaming ? (
          <button
            onClick={() => stopStreaming()}
            className="p-1.5 rounded-lg bg-[var(--danger)] text-white hover:opacity-80 transition-opacity"
            title="Stop generating"
          >
            <Square className="w-4 h-4" />
          </button>
        ) : (
          <button
            onClick={handleSend}
            disabled={!input.trim() && pendingFiles.length === 0}
            className="p-1.5 rounded-lg bg-gradient-to-r from-[var(--accent)] to-[var(--accent-hover)] text-white hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed transition-all liquid-inner-shadow shadow-md shadow-[var(--accent)]/20 active:scale-95"
            title="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Suggestion chips — shown when input is empty */}
      {showSuggestions && (
        <div className="flex flex-wrap gap-2 mt-2 mb-1 px-0.5">
          {[
            t('chat_suggestion_summarize'),
            t('chat_suggestion_new_task'),
            t('chat_suggestion_plan_week'),
            t('chat_suggestion_whats_new'),
          ].map((text) => (
            <button
              key={text}
              onClick={() => handleSuggestionClick(text)}
              className="px-3 py-1 rounded-full text-xs border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors bg-transparent"
            >
              {text}
            </button>
          ))}
        </div>
      )}

      {/* Slash command hint dropdown */}
      {showSlashMenu && (
        <div className="mt-1.5 mb-1 px-2 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-primary)] shadow-lg">
          <p className="text-[10px] text-[var(--text-muted)] px-1 pb-1 font-semibold uppercase tracking-wider">
            {t('chat_slash_commands')}
          </p>
          {[
            t('chat_slash_task'),
            t('chat_slash_help'),
            t('chat_slash_clear'),
          ].map((cmd) => {
            const cmdName = cmd.split(' ')[0].toLowerCase()
            const isHighlighted = slashFilter === '' || cmdName.startsWith(slashFilter)
            return (
              <div
                key={cmd}
                className={`px-2 py-1 text-xs rounded transition-colors ${
                  isHighlighted
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] opacity-50'
                }`}
              >
                {cmd}
              </div>
            )
          })}
        </div>
      )}

      <p className="text-[10px] text-[var(--text-muted)] mt-1.5 px-1">
        {isRecording
          ? '🎤 Recording... tap the red mic button to stop and send'
          : isTranscribing
          ? '⏳ Transcribing audio...'
          : recordingError
          ? `⚠️ ${recordingError}`
          : 'Hermes may make mistakes. Verify important information.'}
      </p>
    </div>
  )
}
