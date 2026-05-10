import { useState } from 'react'
import { ChevronDown, ChevronRight, FileText, ExternalLink } from 'lucide-react'
import type { FootnoteItem } from '../types'

interface ParsedFootnote {
  index: number
  text: string
  url?: string
}

export default function Footnotes({ content, footnoteItems }: {
  content: string
  footnoteItems?: FootnoteItem[]
}) {
  const [expanded, setExpanded] = useState(false)

  const markdownFootnotes = parseFootnotes(content)
  const sources = (footnoteItems || []).filter(item => item.type === 'source')
  const actions = (footnoteItems || []).filter(item => item.type === 'action')
  const totalCount = sources.length + actions.length + markdownFootnotes.length

  if (totalCount === 0) return null

  const handleVaultClick = (path: string) => {
    window.dispatchEvent(new CustomEvent('hermes-navigate', {
      detail: { view: 'vault', filePath: path }
    }))
  }

  return (
    <div className="mt-3 pt-2 border-t border-[var(--border)]/50">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
      >
        {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        <FileText className="w-3 h-3" />
        <span>{totalCount} footnote{totalCount > 1 ? 's' : ''}</span>
      </button>

      {expanded && (
        <div className="mt-1.5 space-y-2">
          {/* Sources section */}
          {sources.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]/60 mb-1">
                Sources
              </div>
              <div className="space-y-1">
                {sources.map((item, i) => (
                  <div key={`src-${i}`} className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                    <span className="shrink-0">{item.emoji}</span>
                    <span>{item.label}</span>
                    {item.count && item.count > 1 && (
                      <span className="text-[var(--text-muted)]/60">({item.count})</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Actions section */}
          {actions.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]/60 mb-1">
                Actions
              </div>
              <div className="space-y-1">
                {actions.map((item, i) => (
                  <div key={`act-${i}`} className="flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                    <span className="shrink-0">{item.emoji}</span>
                    {item.path ? (
                      <button
                        onClick={() => handleVaultClick(item.path!)}
                        className="text-[var(--accent)] hover:underline cursor-pointer inline-flex items-center gap-0.5"
                      >
                        <span>{item.label}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </button>
                    ) : (
                      <span>{item.label}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Markdown footnotes */}
          {markdownFootnotes.length > 0 && (
            <div>
              {sources.length > 0 || actions.length > 0 ? (
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]/60 mb-1">
                  Footnotes
                </div>
              ) : null}
              <div className="space-y-1">
                {markdownFootnotes.map((fn) => (
                  <div key={fn.index} id={`fn-${fn.index}`} className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="shrink-0 w-4 h-4 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center text-[10px] font-medium text-[var(--text-muted)]">
                      {fn.index}
                    </span>
                    <span>
                      {fn.url ? (
                        <a href={fn.url} target="_blank" rel="noopener noreferrer"
                          className="text-[var(--accent)] hover:underline">
                          {fn.text}
                        </a>
                      ) : (
                        fn.text
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function parseFootnotes(content: string): ParsedFootnote[] {
  const lines = content.split('\n')
  const footnotes: ParsedFootnote[] = []

  const fnRegex = /^\[?\^?(\d+)\]?:\s+(.+)$/
  const urlRegex = /\[(.+?)\]\((.+?)\)/

  let inFootnotes = false
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim()
    if (!line) {
      if (inFootnotes) break
      continue
    }

    const match = line.match(fnRegex)
    if (match) {
      inFootnotes = true
      const text = match[2]
      const urlMatch = text.match(urlRegex)
      footnotes.unshift({
        index: parseInt(match[1]),
        text: urlMatch ? urlMatch[1] : text,
        url: urlMatch ? urlMatch[2] : undefined,
      })
    } else if (!inFootnotes) {
      continue
    } else {
      break
    }
  }

  return footnotes
}
