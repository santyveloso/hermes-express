import { useEffect, useState, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeRaw from 'rehype-raw'
import { Copy, Check, BotMessageSquare, Clock, Trash2, RefreshCw, ExternalLink } from 'lucide-react'
import { getAudioUrl } from '../lib/audio-persist'
import Footnotes from './Footnotes'
import CollapsibleThought from './CollapsibleThought'
import type { FootnoteItem } from '../types'

// Relative timestamp helper
function relativeTime(iso?: string): string {
  if (!iso) return ''
  const now = Date.now()
  const then = new Date(iso).getTime()
  const diff = now - then
  if (diff < 0) return 'just now'
  const sec = Math.floor(diff / 1000)
  if (sec < 60) return 'just now'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  if (day < 7) return `${day}d ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

function MermaidBlock({ code }: { code: string }) {
  const [svg, setSvg] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    setLoading(true)
    setSvg(null)
    setError(false)
    import('mermaid').then((mod) => {
      const mermaid = mod.default
      mermaid.initialize({ startOnLoad: false, theme: 'dark',
        themeVariables: { background: '#131829', primaryColor: '#7c9bff',
          primaryTextColor: '#dce3f8', primaryBorderColor: '#1f2640',
          lineColor: '#7c9bff', secondaryColor: '#181e33', tertiaryColor: '#131829' } })
      const id = `m-${Math.random().toString(36).slice(2, 8)}`
      mermaid.render(id, code).then((r) => { setSvg(r.svg); setLoading(false) })
        .catch(() => { setError(true); setLoading(false) })
    }).catch(() => { setError(true); setLoading(false) })
  }, [code])

  if (loading) return <div className="my-3 p-4 text-xs text-[var(--text-muted)]">Rendering diagram...</div>
  if (error || !svg) return <CodeBlock language="mermaid" code={code} />
  return <div className="my-3 rounded-xl border border-[var(--border)] bg-[var(--theme-panel)] p-3" dangerouslySetInnerHTML={{ __html: svg }} />
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="relative group my-2 rounded-xl overflow-hidden border border-[var(--border)]">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--bg-secondary)]/80 border-b border-[var(--border)]">
        <span className="text-[11px] text-[var(--text-muted)] font-mono">{language || 'code'}</span>
        <button onClick={() => { navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000) }}
          className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
          {copied ? <Check className="w-3 h-3 text-[var(--success)]" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-sm leading-relaxed bg-[var(--theme-bg)] m-0">
        <code className="text-[var(--text-primary)]">{code}</code>
      </pre>
    </div>
  )
}

function InlineCode({ children }: { children: React.ReactNode }) {
  const code = String(children).trim()
  
  // Detect vault file paths — clickable to open in VaultBrowser
  const isVaultPath = /[/\\]/.test(code) && /\.(md|tsx?|jsx?|py|json|ya?ml|css|html|pdf|png|svg|env|toml)$/i.test(code)
  
  if (isVaultPath) {
    const handleClick = (e: React.MouseEvent) => {
      e.preventDefault()
      window.dispatchEvent(new CustomEvent('hermes-navigate', {
        detail: { view: 'vault', filePath: code }
      }))
    }
    return (
      <code
        onClick={handleClick}
        className="px-1.5 py-0.5 rounded-md bg-[var(--bg-tertiary)] text-[var(--accent)] text-sm font-mono cursor-pointer hover:underline inline-flex items-center gap-0.5"
        title={`Open ${code} in Vault Browser`}
      >
        <span>📄</span> {children}
        <ExternalLink className="w-2.5 h-2.5 ml-0.5 opacity-50" />
      </code>
    )
  }
  
  return <code className="px-1.5 py-0.5 rounded-md bg-[var(--bg-tertiary)] text-[var(--accent)] text-sm font-mono">{children}</code>
}

// Pre-process footnotes: convert [^N] to superscript anchor links
function preprocessFootnotes(content: string): string {
  return content.replace(/\[\^(\d+)\]/g, '<sup><a href="#fn-$1" class="footnote-ref">$1</a></sup>')
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const timeoutRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        navigator.clipboard.writeText(text)
        setCopied(true)
        if (timeoutRef.current !== null) clearTimeout(timeoutRef.current)
        timeoutRef.current = window.setTimeout(() => setCopied(false), 1500)
      }}
      className="opacity-0 group-hover:opacity-100 hover:!opacity-100 transition-opacity p-1 rounded-md hover:bg-black/20 text-white/60 hover:text-white/90"
      title="Copy message"
    >
      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
    </button>
  )
}

export default function MessageBubble({ role, content, isStreaming, audioUrl, audioData, images, thought, toolCallCount, created_at, footnoteItems, onDelete, onRegenerate }: {
  role: 'user' | 'assistant' | 'system'
  content: string
  isStreaming?: boolean
  audioUrl?: string
  audioData?: string
  images?: string[]
  thought?: string
  toolCallCount?: number
  created_at?: string
  footnoteItems?: FootnoteItem[]
  onDelete?: () => void
  onRegenerate?: () => void
}) {
  return (
    <div className={`flex ${role === 'user' ? 'justify-end' : 'justify-start'} mb-4 group`}>
      {/* Agent avatar (left side) */}
      {role === 'assistant' && (
        <div className="w-8 h-8 rounded-full bg-[var(--accent-subtle)] flex items-center justify-center flex-shrink-0 mr-3 self-end shadow-sm border border-[var(--theme-glass-border)]">
          <BotMessageSquare className="w-4 h-4 text-[var(--accent)]" />
        </div>
      )}

      <div className={`relative max-w-[75%] min-w-0 ${
        role === 'user'
          ? 'glass-panel rounded-2xl rounded-br-md px-4 py-3 bg-white/50 dark:bg-white/10'
          : 'glass-card rounded-2xl rounded-bl-md px-4 py-3 border-l-4 border-l-[var(--accent)]/40'
      }`}>
        {/* Copy button */}
        <div className={`absolute -top-1.5 flex gap-0.5 ${role === 'user' ? '-left-7' : '-right-7'} ${isStreaming ? 'hidden' : ''}`}>
          {role === 'assistant' && onRegenerate && (
            <button
              onClick={(e) => { e.stopPropagation(); onRegenerate() }}
              className="opacity-0 group-hover:opacity-100 hover:!opacity-100 transition-opacity p-1 rounded-md hover:bg-black/20 text-white/40 hover:text-[var(--accent)]"
              title="Regenerate response"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          )}
          {onDelete && (
            <button
              onClick={(e) => { e.stopPropagation(); onDelete() }}
              className="opacity-0 group-hover:opacity-100 hover:!opacity-100 transition-opacity p-1 rounded-md hover:bg-black/20 text-white/40 hover:text-[var(--danger)]"
              title="Delete message"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <CopyButton text={content} />
        </div>

        {/* Collapsible thought tray for thinking content */}
        {role === 'assistant' && thought && (
          <div className="mb-2">
            <CollapsibleThought thought={thought} toolCallCount={toolCallCount} />
          </div>
        )}

        {/* Timestamp */}
        {created_at && !isStreaming && (
          <div className={`flex items-center gap-1 mb-1.5 ${role === 'user' ? 'justify-end' : ''}`}>
            <Clock className="w-2.5 h-2.5 text-[var(--text-muted)]/60" />
            <span className="text-[10px] text-[var(--text-muted)]/60 font-medium">{relativeTime(created_at)}</span>
          </div>
        )}

        {/* Audio player */}
        {(audioUrl || audioData) && (
          <div className={role === 'assistant' ? 'mb-2' : ''}>
            <AudioPlayer key={audioUrl || getAudioUrl({ audioUrl, audioData }) || ''} src={audioUrl || getAudioUrl({ audioUrl, audioData }) || ''} />
          </div>
        )}

        {/* Image attachments */}
        {images && images.length > 0 && (
          <div className={`flex flex-wrap gap-2 ${role === 'user' ? '' : 'mb-2'}`}>
            {images.map((img, i) => (
              <img
                key={i}
                src={img}
                alt={`Image ${i + 1}`}
                className="max-w-[240px] max-h-[240px] rounded-xl object-cover border border-[var(--border)] cursor-pointer hover:opacity-90 transition-opacity"
                onClick={() => window.open(img, '_blank')}
              />
            ))}
          </div>
        )}

        {/* Text content */}
        {(!audioUrl || role !== 'user') && (role === 'assistant' ? (
          <div className="prose prose-invert prose-sm max-w-none leading-relaxed">
            <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]} components={{
              code({ className, children }) {
                const match = /language-(\w+)/.exec(className || '')
                const code = String(children).replace(/\n$/, '')
                if (match && match[1] === 'mermaid') return <MermaidBlock code={code} />
                if (match) return <CodeBlock language={match[1]} code={code} />
                return <InlineCode>{children}</InlineCode>
              },
              pre({ children }) { return <>{children}</> },
              table({ children }) { return <div className="overflow-x-auto my-2"><table className="min-w-full text-sm border-collapse border border-[var(--border)]">{children}</table></div> },
              th({ children }) { return <th className="border border-[var(--border)] px-3 py-1.5 bg-[var(--bg-secondary)] text-left font-medium">{children}</th> },
              td({ children }) { return <td className="border border-[var(--border)] px-3 py-1.5">{children}</td> },
              blockquote({ children }) { return <blockquote className="border-l-2 border-[var(--accent)] pl-3 italic text-[var(--text-secondary)] my-2">{children}</blockquote> },
              ul({ children }) { return <ul className="list-disc pl-4 my-1 space-y-0.5">{children}</ul> },
              ol({ children }) { return <ol className="list-decimal pl-4 my-1 space-y-0.5">{children}</ol> },
              h1({ children }) { return <h1 className="text-lg font-semibold mt-3 mb-1 text-[var(--text-primary)]">{children}</h1> },
              h2({ children }) { return <h2 className="text-base font-semibold mt-3 mb-1 text-[var(--text-primary)]">{children}</h2> },
              h3({ children }) { return <h3 className="text-sm font-semibold mt-2 mb-1 text-[var(--text-primary)]">{children}</h3> },
              a({ href, children }) { return <a href={href} target="_blank" rel="noopener noreferrer" className="text-[var(--accent)] hover:underline">{children}</a> },
              hr() { return <hr className="border-[var(--border)] my-3" /> },
            }}>
              {preprocessFootnotes(content)}
            </ReactMarkdown>
            {isStreaming && <span className="inline-block w-2 h-4 bg-[var(--accent)] animate-pulse ml-0.5 rounded-sm" />}
            {!isStreaming && <Footnotes content={content} footnoteItems={footnoteItems} />}
          </div>
        ) : (
          <div className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-primary)]">{content}</div>
        ))}
      </div>
    </div>
  )
}

function AudioPlayer({ src }: { src: string }) {
  const [playing, setPlaying] = useState(false)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)
  const audioRef = useRef<HTMLAudioElement | null>(null)

  useEffect(() => {
    const audio = new Audio(src)
    audioRef.current = audio

    audio.onloadedmetadata = () => setDuration(audio.duration)
    audio.ontimeupdate = () => setCurrentTime(audio.currentTime)
    audio.onended = () => setPlaying(false)

    return () => {
      audio.pause()
      audio.src = ''
    }
  }, [src])

  const togglePlay = () => {
    if (!audioRef.current) return
    if (playing) {
      audioRef.current.pause()
    } else {
      audioRef.current.play()
    }
    setPlaying(!playing)
  }

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0
  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

  return (
    <div className="flex items-center gap-2 min-w-[180px]" onClick={(e) => e.stopPropagation()}>
      <button onClick={togglePlay}
        className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors shrink-0">
        <span className="text-sm">{playing ? '⏸' : '▶'}</span>
      </button>
      <div className="flex-1 h-1.5 bg-white/20 rounded-full overflow-hidden cursor-pointer"
        onClick={(e) => {
          if (!audioRef.current || !duration) return
          const rect = e.currentTarget.getBoundingClientRect()
          const pct = (e.clientX - rect.left) / rect.width
          audioRef.current.currentTime = pct * duration
        }}>
        <div className="h-full rounded-full bg-white/70 transition-all duration-200" style={{ width: `${progress}%` }} />
      </div>
      <span className="text-[11px] text-white/70 font-mono shrink-0 w-8 text-right">
        {playing ? fmt(currentTime) : fmt(duration)}
      </span>
    </div>
  )
}
