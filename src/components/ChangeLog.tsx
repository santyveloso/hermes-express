import { useState, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { X, Loader2 } from 'lucide-react'
import { readVaultFile } from '../lib/vault'

const CHANGELOG_PATH = 'Changelog/CHANGELOG.md'

export default function ChangeLog({ onClose }: { onClose: () => void }) {
  const [content, setContent] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const load = async () => {
      try {
        const md = await readVaultFile(CHANGELOG_PATH)
        setContent(md || '*Changelog nao encontrado.*')
      } catch {
        setContent('*Erro ao carregar changelog.*')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  return (
    <>
      {/* Backdrop */}
      <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" onClick={onClose} />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-6 pointer-events-none">
        <div
          className="pointer-events-auto w-full max-w-2xl max-h-[80vh] glass-panel rounded-2xl overflow-hidden flex flex-col"
          style={{
            background: 'color-mix(in srgb, var(--theme-panel) 95%, transparent)',
            backdropFilter: 'blur(40px)',
          }}>
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--theme-glass-border)] shrink-0">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-lg text-[var(--theme-accent)]">history</span>
              <h2 className="text-sm font-semibold text-[var(--theme-text)]">Changelog</h2>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--theme-muted)] hover:text-[var(--theme-text)] hover:bg-[var(--theme-accent-subtle)] transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-5">
            {loading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--theme-muted)]" />
              </div>
            ) : (
              <div className="vault-markdown text-sm">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    h1: ({ children }) => <h1 className="text-base font-bold text-[var(--theme-text)] mt-4 mb-2 pb-1 border-b border-[var(--theme-border)]">{children}</h1>,
                    h2: ({ children }) => <h2 className="text-sm font-bold text-[var(--theme-text)] mt-3 mb-1.5">{children}</h2>,
                    h3: ({ children }) => <h3 className="text-xs font-semibold text-[var(--theme-text)] mt-2 mb-1">{children}</h3>,
                    p: ({ children }) => <p className="text-xs text-[var(--theme-text)] leading-relaxed mb-2">{children}</p>,
                    code: ({ children, ...props }: any) => {
                      const { className } = props
                      const isInline = !className && !props.node?.properties?.className
                      return isInline
                        ? <code className="text-[var(--theme-accent)] bg-[var(--theme-accent-subtle)] px-1 py-0.5 rounded font-mono text-[11px]">{children}</code>
                        : <code className="block bg-[var(--theme-card)]/50 border border-[var(--theme-glass-border)] rounded-lg p-3 text-[11px] font-mono text-[var(--theme-text)] overflow-x-auto my-2">{children}</code>
                    },
                    ul: ({ children }) => <ul className="list-disc pl-4 text-xs text-[var(--theme-text)] space-y-1 mb-2">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal pl-4 text-xs text-[var(--theme-text)] space-y-1 mb-2">{children}</ol>,
                    li: ({ children }) => <li className="text-xs text-[var(--theme-text)] leading-relaxed">{children}</li>,
                    strong: ({ children }) => <strong className="font-semibold text-[var(--theme-text)]">{children}</strong>,
                    hr: () => <hr className="border-[var(--theme-border)] my-3" />,
                    blockquote: ({ children }) => (
                      <blockquote className="border-l-2 border-[var(--theme-accent)]/50 pl-3 my-2 text-xs text-[var(--theme-muted)] italic">
                        {children}
                      </blockquote>
                    ),
                  }}>
                  {content}
                </ReactMarkdown>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
