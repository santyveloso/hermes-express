import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkWikiLink from 'remark-wiki-link'
import rehypeHighlight from 'rehype-highlight'
import rehypeRaw from 'rehype-raw'
import { FileText, Folder, FolderOpen, Search, ArrowLeft, Loader2, File, ExternalLink, Copy, Check, Hash, Tag, BookOpen, Plus, Trash2, Save } from 'lucide-react'
import { getVaultRoot, listVaultFiles, readVaultFile, searchVault, writeVaultFile, deleteVaultFile, type VaultEntry } from '../lib/vault'
import EmptyState from './EmptyState'
import { t } from '../lib/i18n'

/* ───────────────────────────────────────────────
   Frontmatter parser — extracts YAML between ---
   ─────────────────────────────────────────────── */
function parseFrontmatter(content: string): { frontmatter: Record<string, any> | null; body: string } {
  const match = content.match(/^---\n([\s\S]*?)\n---\n/)
  if (!match) return { frontmatter: null, body: content }

  const yaml = match[1]
  const body = content.slice(match[0].length)
  const frontmatter: Record<string, any> = {}

  // Simple line-by-line YAML key: value parser
  for (const line of yaml.split('\n')) {
    const kv = line.match(/^\s*(\w[\w\s-]*?)\s*:\s*(.+)\s*$/)
    if (kv) {
      let val: any = kv[2].trim()
      // Array: [item1, item2]
      if (val.startsWith('[') && val.endsWith(']')) {
        val = val.slice(1, -1).split(',').map((s: string) => s.trim().replace(/^["']|["']$/g, ''))
      }
      // Boolean
      else if (val === 'true') val = true
      else if (val === 'false') val = false
      // Number
      else if (/^\d+$/.test(val)) val = Number(val)
      // String — strip quotes
      else val = val.replace(/^["']|["']$/g, '')
      frontmatter[kv[1].trim()] = val
    }
  }

  return { frontmatter, body }
}

/* ───────────────────────────────────────────────
   Pre-process Obsidian highlight ==text==
   ─────────────────────────────────────────────── */
function preprocessHighlights(content: string): string {
  return content.replace(/==([\s\S]*?)==/g, '<mark class="obsidian-highlight">$1</mark>')
}

/* ───────────────────────────────────────────────
   Pre-process Obsidian tags #tag
   ─────────────────────────────────────────────── */
function preprocessTags(content: string): string {
  // Tags are #word at word boundaries, but not headings (##) or hashtags in URLs
  return content.replace(
    /(^|[\s(])#([a-zA-Z\u00C0-\u024F][\w\u00C0-\u024F\/\-]*[a-zA-Z\u00C0-\u024F\w])/g,
    '$1<span class="obsidian-tag">#$2</span>'
  )
}

/* ───────────────────────────────────────────────
   Frontmatter display component
   ─────────────────────────────────────────────── */
function FrontmatterCard({ data }: { data: Record<string, any> }) {
  const keys = Object.keys(data)
  if (keys.length === 0) return null

  const priorityKeys = ['title', 'tags', 'date', 'aliases']
  const ordered = [
    ...priorityKeys.filter(k => k in data),
    ...keys.filter(k => !priorityKeys.includes(k)),
  ]

  return (
    <div className="frontmatter-card mb-6 rounded-lg border border-[var(--border)] bg-[var(--bg-secondary)] overflow-hidden">
      <div className="px-4 py-2 border-b border-[var(--border)] bg-[var(--bg-tertiary)] flex items-center gap-1.5">
        <FileText className="w-3.5 h-3.5 text-[var(--accent)]" />
        <span className="text-[11px] font-medium text-[var(--text-secondary)] uppercase tracking-wider">Metadata</span>
      </div>
      <div className="px-4 py-3 space-y-1.5">
        {ordered.map((key) => {
          const val = data[key]
          let display: string
          if (Array.isArray(val)) {
            display = val.join(', ')
          } else if (val === true || val === false) {
            display = val ? 'true' : 'false'
          } else {
            display = String(val)
          }
          return (
            <div key={key} className="flex items-start gap-2 text-sm">
              <span className="text-[11px] font-mono text-[var(--accent)] whitespace-nowrap min-w-[64px] uppercase tracking-wider">{key}</span>
              <span className="text-[var(--text-primary)] break-words">{display}</span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/* ───────────────────────────────────────────────
   Obsidian callout detection
   ─────────────────────────────────────────────── */
const CALLOUT_TYPES: Record<string, { bg: string; border: string; icon: string; label: string }> = {
  note:      { bg: 'rgba(108,140,255,0.08)', border: 'var(--accent)',         icon: '📝', label: 'Note' },
  info:      { bg: 'rgba(0,184,255,0.08)',   border: '#00b8ff',              icon: 'ℹ️', label: 'Info' },
  tip:       { bg: 'rgba(0,200,83,0.08)',    border: '#00c853',              icon: '💡', label: 'Tip' },
  warning:   { bg: 'rgba(255,152,0,0.08)',   border: '#ff9800',              icon: '⚠️', label: 'Warning' },
  danger:    { bg: 'rgba(255,82,82,0.08)',   border: '#ff5252',              icon: '🔥', label: 'Danger' },
  caution:   { bg: 'rgba(255,82,82,0.08)',   border: '#ff5252',              icon: '⚡', label: 'Caution' },
  important: { bg: 'rgba(156,39,176,0.08)',  border: '#9c27b0',              icon: '❕', label: 'Important' },
  question:  { bg: 'rgba(0,188,212,0.08)',   border: '#00bcd4',              icon: '❓', label: 'Question' },
  abstract:  { bg: 'rgba(0,188,212,0.08)',   border: '#00bcd4',              icon: '📋', label: 'Abstract' },
  success:   { bg: 'rgba(76,175,80,0.08)',   border: '#4caf50',              icon: '✅', label: 'Success' },
  failure:   { bg: 'rgba(244,67,54,0.08)',   border: '#f44336',              icon: '❌', label: 'Failure' },
  example:   { bg: 'rgba(156,39,176,0.08)',  border: '#9c27b0',              icon: '📌', label: 'Example' },
  quote:     { bg: 'rgba(158,158,158,0.08)', border: '#9e9e9e',              icon: '💬', label: 'Quote' },
}

// CalloutBlock is handled by the markdown pre-processor in renderContent
function CalloutBlock_typeGuard() { void CALLOUT_TYPES; }

/* ───────────────────────────────────────────────
   Code block component
   ─────────────────────────────────────────────── */
function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="relative group my-2 rounded-lg overflow-hidden border border-[var(--border)]">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--bg-secondary)] border-b border-[var(--border)]">
        <span className="text-[11px] text-[var(--text-muted)] font-mono">{language || 'code'}</span>
        <button onClick={() => { navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 2000) }}
          className="flex items-center gap-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
          {copied ? <Check className="w-3 h-3 text-[var(--success)]" /> : <Copy className="w-3 h-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-sm leading-relaxed bg-[#0d0d0d] m-0">
        <code className="text-[var(--text-primary)]">{code}</code>
      </pre>
    </div>
  )
}

/* ───────────────────────────────────────────────
   Task list checkbox
   ─────────────────────────────────────────────── */
function TaskCheckbox({ checked }: { checked: boolean }) {
  return (
    <span className={`inline-flex items-center justify-center w-4 h-4 rounded border mr-1.5 mt-0.5 shrink-0 ${
      checked
        ? 'bg-[var(--success)] border-[var(--success)]'
        : 'border-[var(--text-muted)] bg-transparent'
    }`}>
      {checked && (
        <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={3}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
        </svg>
      )}
    </span>
  )
}

/* ───────────────────────────────────────────────
   Inline code component
   ─────────────────────────────────────────────── */
function InlineCode({ children }: { children: React.ReactNode }) {
  return <code className="px-1 py-0.5 rounded bg-[var(--bg-tertiary)] text-[var(--accent)] text-sm font-mono">{children}</code>
}

/* ───────────────────────────────────────────────
   Wiki link component
   ─────────────────────────────────────────────── */
function WikiLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href="#"
      onClick={(e) => {
        e.preventDefault()
        // Could be extended to navigate vault to the linked note
        // wiki link click handled — navigate to note in vault
      }}
      className="wiki-link inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[var(--accent)] bg-[var(--accent)]/5 hover:bg-[var(--accent)]/15 border border-[var(--accent)]/20 hover:border-[var(--accent)]/40 transition-colors text-sm no-underline"
      title={href}
    >
      <FileText className="w-3 h-3" />
      <span>{children}</span>
    </a>
  )
}

/* ───────────────────────────────────────────────
   Mermaid diagram renderer (lazy-loaded)
   ─────────────────────────────────────────────── */
function MermaidBlock({ code }: { code: string }) {
  const [svg, setSvg] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)

  useEffect(() => {
    if (svg || error) return
    setLoading(true)
    import('mermaid').then((mod) => {
      const mermaid = mod.default
      mermaid.initialize({ startOnLoad: false, theme: 'dark',
        themeVariables: { background: '#1a1a1a', primaryColor: '#6c8cff',
          primaryTextColor: '#e8e8e8', primaryBorderColor: '#2e2e2e',
          lineColor: '#6c8cff', secondaryColor: '#252525', tertiaryColor: '#1a1a1a' } })
      const id = `vm-${Math.random().toString(36).slice(2, 8)}`
      mermaid.render(id, code).then((r) => { setSvg(r.svg); setLoading(false) })
        .catch(() => { setError(true); setLoading(false) })
    }).catch(() => { setError(true); setLoading(false) })
  }, [code])

  if (loading) return <div className="my-3 p-4 text-xs text-[var(--text-muted)]">Rendering diagram...</div>
  if (error || !svg) return <CodeBlock language="mermaid" code={code} />
  return <div className="my-3 rounded-lg border border-[var(--border)] bg-[#1a1a1a] p-3" dangerouslySetInnerHTML={{ __html: svg }} />
}

/* ───────────────────────────────────────────────
   Callout preprocessor — converts > [!type] to HTML
   ─────────────────────────────────────────────── */
function preprocessCallouts(content: string): string {
  const lines = content.split('\n')
  const result: string[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const calloutMatch = line.match(/^>\s*\[!(\w+)\](?:\s+(.*))?$/i)

    if (calloutMatch) {
      const type = calloutMatch[1].toLowerCase()
      const style = CALLOUT_TYPES[type] || CALLOUT_TYPES.note
      const title = calloutMatch[2] || style.label

      // Collect callout body lines (subsequent > lines)
      const bodyLines: string[] = []
      i++
      while (i < lines.length && lines[i].startsWith('>')) {
        bodyLines.push(lines[i].replace(/^>\s?/, ''))
        i++
      }

      // Empty callout body
      const bodyHtml = bodyLines.length > 0
        ? bodyLines.join('\n').replace(/\n{2,}/g, '</p><p>').replace(/\n/g, '<br/>')
        : ''

      result.push(
        `<div class="callout-block" data-callout="${type}">` +
        `<div class="callout-title">` +
        `<span class="callout-icon">${style.icon}</span>` +
        `<span>${title}</span>` +
        `</div>` +
        `<div class="callout-body">${bodyHtml ? '<p>' + bodyHtml + '</p>' : ''}</div>` +
        `</div>`
      )
    } else {
      result.push(line)
      i++
    }
  }

  return result.join('\n')
}


/* ───────────────────────────────────────────────
   Main Vault Browser
   ─────────────────────────────────────────────── */
export default function VaultBrowser({ initialFilePath, onFileOpened }: { initialFilePath?: string | null; onFileOpened?: () => void }) {
  const [root, setRoot] = useState<string>('')
  const [entries, setEntries] = useState<VaultEntry[]>([])
  const [selectedFile, setSelectedFile] = useState<string | null>(null)
  const [fileContent, setFileContent] = useState<string>('')
  const [currentPath, setCurrentPath] = useState<string>('')
  const [pathHistory, setPathHistory] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingFile, setLoadingFile] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<VaultEntry[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [showRaw, setShowRaw] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editContent, setEditContent] = useState('')
  const [showNewNote, setShowNewNote] = useState(false)
  const [newNoteName, setNewNoteName] = useState('')
  const [savingFile, setSavingFile] = useState(false)
  const [deletingFile, setDeletingFile] = useState(false)

  // Wikilink autocomplete
  const [vaultIndex, setVaultIndex] = useState<VaultEntry[]>([])
  const [wikiOpen, setWikiOpen] = useState(false)
  const [wikiQuery, setWikiQuery] = useState('')
  const [wikiCursorPos, setWikiCursorPos] = useState(0)
  const [wikiSelectedIdx, setWikiSelectedIdx] = useState(0)
  const wikiRef = useRef<HTMLDivElement>(null)

  // Load vault index for wikilink autocomplete
  useEffect(() => {
    listVaultFiles(root).then(setVaultIndex).catch(() => {})
  }, [root])

  // Handle edit content change with wikilink detection
  const handleEditChange = useCallback((value: string, cursorPos: number) => {
    setEditContent(value)

    // Detect [[ pattern before cursor
    const before = value.slice(0, cursorPos)
    const lastOpen = before.lastIndexOf('[[')
    if (lastOpen !== -1) {
      const afterOpen = before.slice(lastOpen + 2)
      // Check there's no closing ]] between [[ and cursor
      if (!afterOpen.includes(']]')) {
        setWikiQuery(afterOpen)
        setWikiCursorPos(lastOpen)
        setWikiOpen(true)
        setWikiSelectedIdx(0)
        return
      }
    }
    setWikiOpen(false)
  }, [])

  // Select wikilink suggestion
  const selectWiki = useCallback((name: string) => {
    const before = editContent.slice(0, wikiCursorPos)
    const after = editContent.slice(wikiCursorPos)
    // Find the end of the current [[ query
    const queryEnd = after.indexOf(']]')
    const rest = queryEnd !== -1 ? after.slice(queryEnd + 2) : after.slice(wikiQuery.length)
    const noteName = name.replace(/\.md$/i, '')
    setEditContent(`${before}[[${noteName}]]${rest}`)
    setWikiOpen(false)
  }, [editContent, wikiCursorPos, wikiQuery])

  const wikiSuggestions = useMemo(() => {
    if (!wikiQuery) return vaultIndex.filter(e => e.is_markdown).slice(0, 10)
    const q = wikiQuery.toLowerCase()
    return vaultIndex.filter(e => e.is_markdown && e.name.toLowerCase().includes(q)).slice(0, 10)
  }, [vaultIndex, wikiQuery])

  // Keyboard handler for wikilink navigation
  const handleEditorKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (!wikiOpen) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setWikiSelectedIdx(i => Math.min(i + 1, wikiSuggestions.length - 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setWikiSelectedIdx(i => Math.max(i - 1, 0)) }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); if (wikiSuggestions[wikiSelectedIdx]) selectWiki(wikiSuggestions[wikiSelectedIdx].name) }
    else if (e.key === 'Escape') { e.preventDefault(); setWikiOpen(false) }
  }, [wikiOpen, wikiSuggestions, wikiSelectedIdx, selectWiki])

  // Initial load
  useEffect(() => {
    const init = async () => {
      try {
        const vaultRoot = await getVaultRoot()
        setRoot(vaultRoot)
        setCurrentPath(vaultRoot)
        const files = await listVaultFiles(vaultRoot)
        setEntries(files)
      } catch (err) {
        console.error('Failed to load vault:', err)
      } finally {
        setLoading(false)
      }
    }
    init()
  }, [])

  const navigateTo = useCallback(async (path: string) => {
    setPathHistory((prev) => [...prev, currentPath])
    setCurrentPath(path)
    setLoading(true)
    const files = await listVaultFiles(path)
    setEntries(files)
    setSelectedFile(null)
    setLoading(false)
  }, [currentPath])

  const goBack = useCallback(async () => {
    if (pathHistory.length === 0) return
    const prev = pathHistory[pathHistory.length - 1]
    setPathHistory((prev) => prev.slice(0, -1))
    setCurrentPath(prev)
    setLoading(true)
    const files = await listVaultFiles(prev)
    setEntries(files)
    setSelectedFile(null)
    setLoading(false)
  }, [pathHistory])

  const openFile = useCallback(async (path: string) => {
    setSelectedFile(path)
    setLoadingFile(true)
    setShowRaw(false)
    const content = await readVaultFile(path)
    setFileContent(content)
    setLoadingFile(false)
  }, [])

  // Open file from cross-component navigation (after openFile is declared)
  useEffect(() => {
    if (initialFilePath && root) {
      openFile(initialFilePath)
      onFileOpened?.()
    }
  }, [initialFilePath, root, openFile, onFileOpened])

  const handleEdit = useCallback(() => {
    setEditContent(fileContent)
    setEditing(true)
  }, [fileContent])

  const handleSave = useCallback(async () => {
    if (!selectedFile) return
    setSavingFile(true)
    const result = await writeVaultFile(selectedFile, editContent)
    if (result.ok) {
      setFileContent(editContent)
      setEditing(false)
    }
    setSavingFile(false)
  }, [selectedFile, editContent])

  const handleDelete = useCallback(async () => {
    if (!selectedFile) return
    if (!confirm(`Delete ${selectedFile.split('/').pop()}? This cannot be undone.`)) return
    setDeletingFile(true)
    const result = await deleteVaultFile(selectedFile)
    if (result.ok) {
      setSelectedFile(null)
      setFileContent('')
      setEditing(false)
      navigateTo(currentPath)
    }
    setDeletingFile(false)
  }, [selectedFile, currentPath])

  const handleCreateNote = useCallback(async () => {
    if (!newNoteName.trim()) return
    const name = newNoteName.trim().endsWith('.md') ? newNoteName.trim() : `${newNoteName.trim()}.md`
    const path = currentPath.endsWith('/') ? `${currentPath}${name}` : `${currentPath}/${name}`
    const result = await writeVaultFile(path, `# ${newNoteName.trim()}\n\n`)
    if (result.ok) {
      setShowNewNote(false)
      setNewNoteName('')
      navigateTo(currentPath)
    }
  }, [newNoteName, currentPath])

  const handleSearch = useCallback(async (query: string) => {
    setSearchQuery(query)
    if (!query.trim()) {
      setSearchResults([])
      setIsSearching(false)
      return
    }
    setIsSearching(true)
    const results = await searchVault(query)
    setSearchResults(results)
    setIsSearching(false)
  }, [])

  const getRelativePath = (fullPath: string) => {
    if (!root) return fullPath
    return fullPath.replace(root, '').replace(/^\//, '')
  }

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes}B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`
  }

  // Parse frontmatter + body for display
  const parsed = fileContent ? parseFrontmatter(fileContent) : { frontmatter: null, body: '' }
  const processedBody = preprocessCallouts(preprocessHighlights(preprocessTags(parsed.body)))

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)]" />
        <span className="ml-2 text-sm text-[var(--text-muted)]">Loading vault...</span>
      </div>
    )
  }

  if (!root) {
    return (
      <div className="h-full flex items-center justify-center">
        <EmptyState
          icon={<BookOpen className="w-8 h-8" />}
          title="Vault Not Found"
          description='Could not locate your Obsidian vault. Set VITE_OBSIDIAN_VAULT_PATH in your .env file to point to your vault directory.'
        />
      </div>
    )
  }

  return (
    <div className="flex h-full">
      {/* Sidebar — file tree */}
      <div className="w-72 border-r border-[var(--border)] flex flex-col bg-[var(--bg-secondary)]">
        {/* Search */}
        <div className="p-2 border-b border-[var(--border)]">
          <div className="flex items-center gap-1 bg-[var(--bg-primary)] rounded-lg border border-[var(--border)] px-2 py-1.5 focus-within:border-[var(--accent)]">
            <Search className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              value={searchQuery}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder="Search notes..."
              className="flex-1 bg-transparent border-none outline-none text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]"
            />
            {isSearching && <Loader2 className="w-3 h-3 animate-spin text-[var(--text-muted)]" />}
          </div>
        </div>

        {/* Breadcrumb */}
        <div className="flex items-center gap-1 px-2 py-1.5 border-b border-[var(--border)]">
          {pathHistory.length > 0 && (
            <button onClick={goBack} className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]">
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          )}
          <span className="text-[11px] text-[var(--text-muted)] truncate flex-1">
            {getRelativePath(currentPath) || 'Vault'}
          </span>
          <button onClick={() => setShowNewNote(true)}
            className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] hover:text-[var(--accent)]"
            title="New note">
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* New note dialog */}
        {showNewNote && (
          <div className="px-2 py-2 border-b border-[var(--border)] bg-[var(--bg-secondary)]">
            <input
              value={newNoteName}
              onChange={(e) => setNewNoteName(e.target.value)}
              placeholder="Note name..."
              autoFocus
              className="w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)] mb-1.5"
              onKeyDown={(e) => { if (e.key === 'Enter') handleCreateNote(); if (e.key === 'Escape') setShowNewNote(false) }}
            />
            <div className="flex gap-1.5">
              <button onClick={handleCreateNote}
                className="flex-1 px-2 py-1 rounded text-[10px] font-medium bg-[var(--accent)] text-white hover:opacity-90">
                Create
              </button>
              <button onClick={() => setShowNewNote(false)}
                className="px-2 py-1 rounded text-[10px] font-medium border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* File list or search results */}
        <div className="flex-1 overflow-y-auto p-1">
          {searchQuery ? (
            searchResults.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] text-center py-4">
                {isSearching ? 'Searching...' : 'No results'}
              </p>
            ) : (
              searchResults.map((entry) => (
                <button
                  key={entry.path}
                  onClick={() => openFile(entry.path)}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left transition-colors ${
                    selectedFile === entry.path
                      ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
                  <span className="truncate flex-1">{entry.name}</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{formatSize(entry.size)}</span>
                </button>
              ))
            )
          ) : entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full p-4 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-[var(--text-muted)] opacity-50" />
              <p className="text-xs text-[var(--text-muted)]">Could not load vault files.</p>
              <p className="text-[10px] text-[var(--text-muted)] opacity-60">Make sure the bridge server is running (python3 bridge.py on port 8643)</p>
            </div>
          ) : (
            entries.map((entry) => (
              <div key={entry.path}>
                {entry.is_dir ? (
                  <button
                    onClick={() => navigateTo(entry.path)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                  >
                    <Folder className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
                    <span className="truncate flex-1">{entry.name}</span>
                  </button>
                ) : entry.is_markdown ? (
                  <button
                    onClick={() => openFile(entry.path)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded text-xs text-left transition-colors ${
                      selectedFile === entry.path
                        ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0 text-[var(--accent)]" />
                    <span className="truncate flex-1">{entry.name}</span>
                    <span className="text-[10px] text-[var(--text-muted)]">{formatSize(entry.size)}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 px-2 py-1.5 text-xs text-[var(--text-muted)]">
                    <File className="w-3 h-3 shrink-0" />
                    <span className="truncate flex-1">{entry.name}</span>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Preview panel */}
      <div className="flex-1 overflow-y-auto bg-[var(--bg-primary)]">
        {selectedFile ? (
          loadingFile ? (
            <div className="flex items-center justify-center h-full">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)]" />
            </div>
          ) : (
            <div className="max-w-3xl mx-auto px-6 py-6">
              {/* File header */}
              <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[var(--border)]">
                <FileText className="w-4 h-4 text-[var(--accent)]" />
                <span className="text-sm font-medium text-[var(--text-primary)]">
                  {selectedFile.split('/').pop()}
                </span>
                <span className="text-[10px] text-[var(--text-muted)] ml-auto">
                  {getRelativePath(selectedFile)}
                </span>
                {editing ? (
                  <button onClick={handleSave} disabled={savingFile}
                    className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-[var(--accent)] text-white hover:opacity-90 disabled:opacity-50">
                    <Save className="w-3 h-3" />
                    {savingFile ? 'Saving...' : 'Save'}
                  </button>
                ) : (
                  <button onClick={handleEdit}
                    className="px-2 py-0.5 rounded text-[10px] font-medium border border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)]/30">
                    Edit
                  </button>
                )}
                <button onClick={handleDelete} disabled={deletingFile}
                  className="p-1 rounded hover:bg-[var(--bg-danger)]/10 text-[var(--text-muted)] hover:text-[var(--danger)]"
                  title="Delete note">
                  <Trash2 className="w-3 h-3" />
                </button>
                <button
                  onClick={() => {
                    const encoded = encodeURIComponent(selectedFile)
                    window.open(`obsidian://open?path=${encoded}`, '_blank')
                  }}
                  className="p-1 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"
                  title="Open in Obsidian"
                >
                  <ExternalLink className="w-3 h-3" />
                </button>
                <button
                  onClick={() => setShowRaw(!showRaw)}
                  className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors ${
                    showRaw
                      ? 'bg-[var(--accent)]/10 text-[var(--accent)] border-[var(--accent)]/30'
                      : 'text-[var(--text-muted)] border-[var(--border)] hover:text-[var(--text-secondary)] hover:border-[var(--text-muted)]'
                  }`}
                >
                  {showRaw ? 'Rendered' : 'Raw'}
                </button>
              </div>

              {/* Content: raw or rendered or edit */}
              {editing ? (
                <div className="relative">
                  <textarea
                    value={editContent}
                    onChange={(e) => {
                      const el = e.target
                      handleEditChange(el.value, el.selectionStart)
                    }}
                    onKeyDown={handleEditorKeyDown}
                    onClick={(e) => {
                      const el = e.target as HTMLTextAreaElement
                      handleEditChange(el.value, el.selectionStart)
                    }}
                    onScroll={() => {
                      // Reposition dropdown on scroll
                    }}
                    className="w-full h-[calc(100vh-200px)] bg-[var(--bg-secondary)] border border-[var(--border)] rounded-lg p-4 text-sm font-mono text-[var(--text-primary)] outline-none resize-none focus:border-[var(--accent)]"
                    spellCheck={false}
                  />
                  {/* Wikilink autocomplete dropdown */}
                  {wikiOpen && wikiSuggestions.length > 0 && (
                    <div ref={wikiRef}
                      className="absolute left-4 bottom-4 z-50 min-w-[200px] max-h-[180px] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg-primary)] shadow-xl"
                      style={{ boxShadow: '0 8px 32px rgba(0,0,0,0.4)' }}>
                      <div className="px-3 py-1.5 text-[10px] text-[var(--text-muted)] font-medium border-b border-[var(--border)] uppercase tracking-wider">
                        Wikilink
                      </div>
                      {wikiSuggestions.map((s, i) => (
                        <button key={s.path}
                          onClick={() => selectWiki(s.name)}
                          onMouseEnter={() => setWikiSelectedIdx(i)}
                          className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left transition-colors ${
                            i === wikiSelectedIdx
                              ? 'bg-[var(--accent)]/10 text-[var(--accent)]'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          }`}>
                          <FileText className="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
                          <span className="truncate">{s.name.replace(/\.md$/i, '')}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : showRaw ? (
                <pre className="text-sm text-[var(--text-primary)] whitespace-pre-wrap font-mono leading-relaxed bg-[var(--bg-secondary)] rounded-lg p-4 border border-[var(--border)] overflow-x-auto">
                  {fileContent}
                </pre>
              ) : (
                <div className="vault-markdown">
                  {/* Frontmatter card */}
                  {parsed.frontmatter && <FrontmatterCard data={parsed.frontmatter} />}

                  {/* Rendered markdown */}
                  <div className="prose prose-invert prose-sm max-w-none leading-relaxed">
                    <ReactMarkdown
                      remarkPlugins={[
                        [remarkGfm],
                        [remarkWikiLink, {
                          hrefTemplate: (permalink: string) => permalink,
                          aliasDivider: '|',
                        }],
                      ]}
                      rehypePlugins={[
                        [rehypeHighlight, { detect: true, ignoreMissing: true }],
                        [rehypeRaw],
                      ]}
                      components={{
                        // ── Code blocks ──
                        code({ className, children, ...props }: any) {
                          const match = /language-(\w+)/.exec(className || '')
                          const code = String(children).replace(/\n$/, '')
                          if (match && match[1] === 'mermaid') return <MermaidBlock code={code} />
                          if (match) return <CodeBlock language={match[1]} code={code} />
                          return <InlineCode>{children}</InlineCode>
                        },
                        pre({ children }: any) { return <>{children}</> },

                        // ── Tables ──
                        table({ children }: any) {
                          return (
                            <div className="overflow-x-auto my-3 rounded-lg border border-[var(--border)]">
                              <table className="min-w-full text-sm border-collapse">{children}</table>
                            </div>
                          )
                        },
                        th({ children }: any) {
                          return <th className="border-b border-[var(--border)] px-3 py-2 bg-[var(--bg-secondary)] text-left font-medium text-[var(--text-secondary)] text-xs uppercase tracking-wider">{children}</th>
                        },
                        td({ children }: any) {
                          return <td className="border-b border-[var(--border)] px-3 py-2 text-[var(--text-primary)]">{children}</td>
                        },

                        // ── Blockquotes / Callouts ──
                        blockquote({ children }: any) {
                          // Try to extract the children as text to check for [!type]
                          // We need to handle this carefully with React nodes
                          return (
                            <blockquote className="border-l-2 border-[var(--accent)] pl-3 italic text-[var(--text-secondary)] my-2">
                              {children}
                            </blockquote>
                          )
                        },

                        // ── Lists ──
                        ul({ children }: any) {
                          return <ul className="list-disc pl-5 my-1.5 space-y-0.5">{children}</ul>
                        },
                        ol({ children }: any) {
                          return <ol className="list-decimal pl-5 my-1.5 space-y-0.5">{children}</ol>
                        },
                        li({ children }: any) {
                          // Check if this is a task list item (contains checkbox)
                          const childArr = Array.isArray(children) ? children : [children]
                          const hasInput = childArr.some(
                            (c: any) => c?.type === 'input' || c?.props?.checked !== undefined
                          )
                          if (hasInput) {
                            const checked = childArr.find(
                              (c: any) => c?.props?.checked !== undefined
                            )?.props?.checked
                            return (
                              <li className={`flex items-start gap-1.5 my-1 list-none -ml-5 ${checked ? 'text-[var(--text-muted)] line-through' : ''}`}>
                                <TaskCheckbox checked={!!checked} />
                                <span>{childArr.filter((c: any) => c?.type !== 'input').map((c) => c)}</span>
                              </li>
                            )
                          }
                          return <li className="my-0.5">{children}</li>
                        },

                        // ── Headings ──
                        h1({ children }: any) { return <h1 className="text-xl font-bold mt-5 mb-2 text-[var(--text-primary)] border-b border-[var(--border)] pb-1">{children}</h1> },
                        h2({ children }: any) { return <h2 className="text-lg font-bold mt-4 mb-1.5 text-[var(--text-primary)]">{children}</h2> },
                        h3({ children }: any) { return <h3 className="text-base font-semibold mt-3 mb-1 text-[var(--text-primary)]">{children}</h3> },
                        h4({ children }: any) { return <h4 className="text-sm font-semibold mt-2 mb-0.5 text-[var(--text-primary)]">{children}</h4> },
                        h5({ children }: any) { return <h5 className="text-sm font-medium mt-2 mb-0.5 text-[var(--text-secondary)]">{children}</h5> },
                        h6({ children }: any) { return <h6 className="text-xs font-medium mt-1 mb-0.5 text-[var(--text-muted)] uppercase tracking-wider">{children}</h6> },

                        // ── Links ──
                        a({ href, children }: any) {
                          return (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[var(--accent)] hover:underline underline-offset-2 decoration-1"
                            >
                              {children}
                            </a>
                          )
                        },

                        // ── Horizontal rule ──
                        hr() { return <hr className="border-[var(--border)] my-4" /> },

                        // ── Paragraph ──
                        p({ children }: any) { return <p className="my-1.5 leading-relaxed">{children}</p> },

                        // ── Strong / Em ──
                        strong({ children }: any) { return <strong className="font-semibold text-[var(--text-primary)]">{children}</strong> },
                        em({ children }: any) { return <em className="italic">{children}</em> },

                        // ── Images ──
                        img({ src, alt }: any) {
                          return (
                            <div className="my-3 rounded-lg overflow-hidden border border-[var(--border)]">
                              <img src={src} alt={alt || ''} className="max-w-full h-auto" loading="lazy" />
                              {alt && <div className="px-3 py-1 text-[11px] text-[var(--text-muted)] bg-[var(--bg-secondary)] border-t border-[var(--border)]">{alt}</div>}
                            </div>
                          )
                        },

                        // ── Wiki links (rendered via remark-wiki-link) ──
                        wikiLink({ href, children }: any) {
                          return <WikiLink href={href}>{children}</WikiLink>
                        },

                        // ── Inline code (for raw HTML from rehype-raw) ──
                        mark({ children }: any) {
                          return <mark className="obsidian-highlight px-0.5 rounded bg-yellow-400/30 text-[var(--text-primary)]">{children}</mark>
                        },
                      } as any}
                    >
                      {processedBody}
                    </ReactMarkdown>
                  </div>
                </div>
              )}
            </div>
          )
        ) : (
          <EmptyState
            icon={<BookOpen className="w-7 h-7" />}
            title={(root.split('/').pop() || 'Vault')}
            description="Select a note from the sidebar to preview it"
          />
        )}
      </div>
    </div>
  )
}
