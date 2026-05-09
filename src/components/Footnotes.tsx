import { useState } from 'react'
import { ChevronDown, ChevronRight, FileText } from 'lucide-react'

interface Footnote {
  index: number
  text: string
  url?: string
}

export default function Footnotes({ content }: { content: string }) {
  const [expanded, setExpanded] = useState(false)

  // Parse footnotes from the end of content
  // Supports: [^1]: text, [1]: text, (1) text, or numbered list at end
  const footnotes = parseFootnotes(content)
  if (footnotes.length === 0) return null

  return (
    <div className="mt-3 pt-2 border-t border-[var(--border)]/50">
      <button
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
      >
        {expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        <FileText className="w-3 h-3" />
        <span>{footnotes.length} footnote{footnotes.length > 1 ? 's' : ''}</span>
      </button>
      {expanded && (
        <div className="mt-1.5 space-y-1">
          {footnotes.map((fn) => (
            <div key={fn.index} className="flex items-start gap-2 text-xs text-[var(--text-secondary)]">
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
      )}
    </div>
  )
}

function parseFootnotes(content: string): Footnote[] {
  const lines = content.split('\n')
  const footnotes: Footnote[] = []

  // Match footnotes at the end of content: [^1]: text  or  [1]: text  or  (1) text
  const fnRegex = /^\[?\^?(\d+)\]?:\s+(.+)$/
  const urlRegex = /\[(.+?)\]\((.+?)\)/

  // Process from bottom, stop when we hit non-footnote lines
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
