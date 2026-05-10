import { useState, useMemo } from 'react'
import { useChatStore } from '../stores/chatStore'
import type { Session, SessionFolder } from '../types'
import {
  Plus,  MessageSquare, Trash2, Check, X, Search, FileText,
  PanelLeftClose, PanelLeft, Pencil, Folder, FolderOpen, ChevronRight, Copy, Download
} from 'lucide-react'
import QuickNotesContainer from './QuickNotesContainer'

export type ViewType = 'home' | 'chat' | 'vault' | 'dashboard' | 'tasks' | 'agents' | 'swarm' | 'cron' | 'settings' | 'archive'

interface SessionSidebarProps {
  activeView: ViewType
  onViewChange: (view: ViewType) => void
  onSendToChat: (text: string) => void
  collapsed?: boolean
  onToggleCollapse?: () => void
  sidebarWidth?: number
}

// Primary tabs always visible
const primaryNavItems: { id: ViewType; icon: string; label: string }[] = [
  { id: 'home', icon: 'home', label: 'Home' },
  { id: 'chat', icon: 'chat', label: 'Chat' },
  { id: 'tasks', icon: 'assignment', label: 'Tasks' },
  { id: 'agents', icon: 'smart_toy', label: 'Agents' },
]

// Secondary tabs hidden behind "...More" by default
const secondaryNavItems: { id: ViewType; icon: string; label: string }[] = [
  { id: 'vault', icon: 'account_balance_wallet', label: 'Vault' },
  { id: 'dashboard', icon: 'dashboard', label: 'Dashboard' },
  { id: 'cron', icon: 'calendar_clock', label: 'Cron Jobs' },
  { id: 'swarm', icon: 'group_work', label: 'Swarm Debate' },
  { id: 'settings', icon: 'settings', label: 'Settings' },
]

export default function SessionSidebar({ activeView, onViewChange, onSendToChat, collapsed = false, onToggleCollapse, sidebarWidth = 256 }: SessionSidebarProps) {
  const [showMore, setShowMore] = useState(false)
  const { sessions, folders, activeSessionId, setActiveSession, addSession, deleteSession, renameSession, messagesBySession, searchSessions, createFolder, renameFolder, deleteFolder, toggleFolder, moveSessionToFolder } = useChatStore()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editTitle, setEditTitle] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [draggingSessionId, setDraggingSessionId] = useState<string | null>(null)

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return null
    return searchSessions(searchQuery)
  }, [searchQuery, sessions, messagesBySession])

  const handleNewChat = () => { addSession(); onViewChange('chat') }
  const handleSessionClick = (id: string) => { setActiveSession(id); onViewChange('chat') }
  const handleDelete = (e: React.MouseEvent, id: string) => { e.stopPropagation(); deleteSession(id) }
  const handleDoubleClick = (id: string, currentTitle: string) => { setEditingId(id); setEditTitle(currentTitle) }
  const handleRenameConfirm = () => { if (editingId && editTitle.trim()) renameSession(editingId, editTitle.trim()); setEditingId(null) }
  const handleRenameCancel = () => { setEditingId(null) }
  const handleCreateFolder = () => {
    const name = window.prompt('Folder name')?.trim()
    if (name) createFolder(name)
  }
  const handleRenameFolder = (folder: SessionFolder) => {
    const name = window.prompt('Rename folder', folder.name)?.trim()
    if (name && name !== folder.name) renameFolder(folder.id, name)
  }
  const handleDeleteFolder = (folder: SessionFolder) => {
    const ok = window.confirm(`Delete folder "${folder.name}"? Sessions inside it will move back to Unfiled.`)
    if (ok) deleteFolder(folder.id)
  }
  const handleDropOnFolder = (e: React.DragEvent, folderId: string | null) => {
    e.preventDefault()
    const sessionId = e.dataTransfer.getData('text/session-id') || draggingSessionId
    if (sessionId) moveSessionToFolder(sessionId, folderId)
    setDraggingSessionId(null)
  }
  const handleExportSession = (session: Session) => {
    const msgs = messagesBySession[session.id] || []
    const lines = [`# ${session.title}`, `> Exported from Hermes Express`, `> ${new Date().toISOString().split('T')[0]}`, '', '']
    for (const msg of msgs) {
      const prefix = msg.role === 'user' ? '## 👤 User' : msg.role === 'assistant' ? '## 🤖 Assistant' : '## ⚙️ System'
      lines.push(`${prefix}\n\n${msg.content}\n`)
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${session.title.replace(/[^a-zA-Z0-9]/g, '_')}.md`
    a.click()
    URL.revokeObjectURL(url)
  }

  // Collapsed mode
  if (collapsed) {
    return (
      <div className="w-16 bg-[var(--bg-secondary)] border-r border-[var(--border)] flex flex-col h-full items-center py-2 shrink-0">
        <button onClick={onToggleCollapse}
          className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors mb-2"
          title="Expand sidebar (Ctrl+B)">
          <PanelLeft className="w-4 h-4" />
        </button>
        <div className="mb-3">
          <img src="/assets/logo.jpeg" alt="Hermes" className="w-8 h-8 rounded-lg mx-auto" />
        </div>
        <nav className="flex flex-col items-stretch gap-1 flex-1 w-full px-2">
          {[...primaryNavItems, ...secondaryNavItems].map(({ id, icon, label }) => {
            const isActive = activeView === id
            return (
              <button key={id} onClick={() => onViewChange(id)}
                className={`relative flex items-center justify-center h-10 rounded-xl text-sm transition-all ${
                  isActive
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
                title={label}>
                <span className="material-symbols-outlined text-lg" style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}>
                  {icon}
                </span>
              </button>
            )
          })}
        </nav>
      </div>
    )
  }

  // Expanded mode
  return (
    <div className="bg-[var(--bg-secondary)]/80 backdrop-blur-sm border-r border-[var(--border)] flex flex-col h-full shrink-0" style={{ width: sidebarWidth + 'px' }}>
      {/* Header */}
      <div className="p-3 border-b border-[var(--border)] space-y-2">
        {/* Brand */}
        <div className="flex items-center gap-2 px-1 mb-1">
          <img src="/assets/logo.jpeg" alt="Hermes Express" className="w-6 h-6 rounded-md" />
          <span className="text-sm font-semibold text-[var(--text-primary)] tracking-tight">Hermes Express</span>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={handleNewChat}
            className="flex-1 flex items-center justify-center gap-2 px-3 py-2.5 rounded-full bg-gradient-to-r from-[var(--accent)] to-[var(--accent-hover)] text-white text-sm font-medium hover:opacity-90 transition-opacity liquid-inner-shadow shadow-md shadow-[var(--accent)]/20">
            <span className="material-symbols-outlined text-lg" style={{ fontVariationSettings: "'FILL' 1" }}>add</span>
            New Chat
          </button>
          <button onClick={onToggleCollapse}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
            title="Collapse sidebar (Ctrl+B)">
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>
        <div className="flex items-center gap-1 bg-[var(--theme-input)]/70 backdrop-blur-sm rounded-xl border border-[var(--border)] px-2 py-1.5 focus-within:border-[var(--accent)] transition-colors">
          <Search className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
          <input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search sessions..." className="flex-1 bg-transparent border-none outline-none text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)]" />
          {searchQuery && <button onClick={() => setSearchQuery('')} className="text-[var(--text-muted)] hover:text-[var(--text-secondary)]"><X className="w-3 h-3" /></button>}
        </div>
      </div>

      {/* Session list */}
      <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
        <div className="flex items-center justify-between px-2 pt-2 pb-1">
          <p className="text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wider font-mono">
            {searchResults !== null ? `Search (${searchResults.length})` : sessions.length === 0 && folders.length > 0 ? 'Folders' : 'Sessions'}
          </p>
          {searchResults === null && (
            <button onClick={handleCreateFolder} className="p-1 rounded-md text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-hover)]" title="New folder">
              <Plus className="w-3 h-3" />
            </button>
          )}
        </div>

        {searchResults !== null ? (
          searchResults.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] px-2 py-4 text-center">No results found</p>
          ) : (
            searchResults.map(({ session, matchType, preview }) => (
              <button key={session.id} onClick={() => { setActiveSession(session.id); onViewChange('chat'); setSearchQuery('') }}
                className={`w-full flex items-start gap-2 px-3 py-2 rounded-xl text-sm transition-all text-left ${
                  activeSessionId === session.id && activeView === 'chat'
                    ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}>
                {matchType === 'content' ? <FileText className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[var(--accent)]" /> : <MessageSquare className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
                <div className="min-w-0">
                  <span className="block truncate text-xs font-medium">{session.title}</span>
                  {preview && <span className="block truncate text-[10px] text-[var(--text-muted)] mt-0.5">{preview}</span>}
                </div>
              </button>
            ))
          )
        ) : sessions.length === 0 && folders.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] px-2 py-4 text-center">No sessions yet.<br />Start a new chat!</p>
        ) : (
          <SessionFolderList
            sessions={sessions}
            folders={folders}
            activeSessionId={activeSessionId}
            activeView={activeView}
            editingId={editingId}
            editTitle={editTitle}
            setEditTitle={setEditTitle}
            handleSessionClick={handleSessionClick}
            handleDelete={handleDelete}
            handleDoubleClick={handleDoubleClick}
            handleRenameConfirm={handleRenameConfirm}
            handleRenameCancel={handleRenameCancel}
            setDraggingSessionId={setDraggingSessionId}
            toggleFolder={toggleFolder}
            renameFolder={handleRenameFolder}
            deleteFolder={handleDeleteFolder}
        handleDropOnFolder={handleDropOnFolder}
        handleExportSession={handleExportSession}
      />
        )}
      </div>

      {/* Quick Notes */}
      <QuickNotesContainer onSendToChat={onSendToChat} />

      {/* Bottom nav — pill style */}
      <div className="border-t border-[var(--border)] p-2 space-y-0.5">
        {primaryNavItems.map(({ id, icon, label }) => (
          <NavItem key={id} icon={icon} label={label} active={activeView === id} onClick={() => onViewChange(id)} />
        ))}
        {/* "More" toggle to reveal secondary nav items */}
        <button onClick={() => setShowMore((s) => !s)}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-full text-sm transition-all ${
            showMore
              ? 'text-[var(--accent)] bg-[var(--accent-subtle)]'
              : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
          }`}>
          <span className="material-symbols-outlined text-lg">{showMore ? 'expand_less' : 'more_horiz'}</span>
          <span className="font-medium">{showMore ? 'Less' : 'More'}</span>
        </button>
        {showMore && secondaryNavItems.map(({ id, icon, label }) => (
          <NavItem key={id} icon={icon} label={label} active={activeView === id} onClick={() => onViewChange(id)} />
        ))}
      </div>
    </div>
  )
}

interface SessionFolderListProps {
  sessions: Session[]
  folders: SessionFolder[]
  activeSessionId: string | null
  activeView: ViewType
  editingId: string | null
  editTitle: string
  setEditTitle: (value: string) => void
  handleSessionClick: (id: string) => void
  handleDelete: (event: React.MouseEvent, id: string) => void
  handleDoubleClick: (id: string, currentTitle: string) => void
  handleRenameConfirm: () => void
  handleRenameCancel: () => void
  setDraggingSessionId: (id: string | null) => void
  toggleFolder: (id: string) => void
  renameFolder: (folder: SessionFolder) => void
  deleteFolder: (folder: SessionFolder) => void
  handleDropOnFolder: (event: React.DragEvent, folderId: string | null) => void
  handleExportSession: (session: Session) => void
}

function SessionFolderList({ sessions, folders, activeSessionId, activeView, editingId, editTitle, setEditTitle, handleSessionClick, handleDelete, handleDoubleClick, handleRenameConfirm, handleRenameCancel, setDraggingSessionId, toggleFolder, renameFolder, deleteFolder, handleDropOnFolder, handleExportSession }: SessionFolderListProps) {
  const looseSessions = sessions.filter((s) => !s.folderId)
  const sessionRow = (session: Session) => (
    <div key={session.id}
      draggable={editingId !== session.id}
      onDragStart={(e) => { e.dataTransfer.setData('text/session-id', session.id); setDraggingSessionId(session.id) }}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move' }}
      onDrop={(e) => {
        e.preventDefault()
        const draggedId = e.dataTransfer.getData('text/session-id')
        if (draggedId && draggedId !== session.id) {
          // Dragging over another session → reorder
          useChatStore.getState().reorderSession(draggedId, session.id)
          setDraggingSessionId(null)
        }
      }}
      onDragEnd={() => setDraggingSessionId(null)}
      className={`group flex items-center gap-2 px-3 py-2 rounded-xl text-sm transition-all cursor-pointer ${
        activeSessionId === session.id && activeView === 'chat'
          ? 'bg-[var(--accent-subtle)] text-[var(--accent)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
      }`}
      onClick={() => handleSessionClick(session.id)}>
      <MessageSquare className="w-3.5 h-3.5 shrink-0" />
      {editingId === session.id ? (
        <div className="flex-1 flex items-center gap-1 min-w-0">
          <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleRenameConfirm(); if (e.key === 'Escape') handleRenameCancel() }}
            className="flex-1 bg-[var(--bg-primary)] border border-[var(--accent)] rounded px-1.5 py-0.5 text-xs text-[var(--text-primary)] outline-none min-w-0" autoFocus onClick={(e) => e.stopPropagation()} />
          <button onClick={(e) => { e.stopPropagation(); handleRenameConfirm() }} className="text-[var(--success)] hover:opacity-80"><Check className="w-3 h-3" /></button>
          <button onClick={(e) => { e.stopPropagation(); handleRenameCancel() }} className="text-[var(--danger)] hover:opacity-80"><X className="w-3 h-3" /></button>
        </div>
      ) : (
        <>
          <span className="truncate flex-1" onDoubleClick={() => handleDoubleClick(session.id, session.title)} title="Double-click to rename; drag to folders">{session.title}</span>
          <button onClick={(e) => { e.stopPropagation(); handleDoubleClick(session.id, session.title) }} className="opacity-0 group-hover:opacity-100 hover:text-[var(--accent)] transition-opacity p-0.5" title="Rename"><Pencil className="w-3 h-3" /></button>
          <button onClick={(e) => { e.stopPropagation(); useChatStore.getState().forkConversation(session.id) }} className="opacity-0 group-hover:opacity-100 hover:text-[var(--accent)] transition-opacity p-0.5" title="Fork conversation"><Copy className="w-3 h-3" /></button>
          <button onClick={(e) => { e.stopPropagation(); handleExportSession(session) }} className="opacity-0 group-hover:opacity-100 hover:text-[var(--accent)] transition-opacity p-0.5" title="Export as Markdown"><Download className="w-3 h-3" /></button>
          <button onClick={(e) => handleDelete(e, session.id)} className="opacity-0 group-hover:opacity-100 hover:text-[var(--danger)] transition-opacity p-0.5" title="Delete session"><Trash2 className="w-3 h-3" /></button>
        </>
      )}
    </div>
  )

  return <>
    {folders.map((folder) => {
      const items = sessions.filter((s) => s.folderId === folder.id)
      return <div key={folder.id} className="mb-1" onDragOver={(e) => e.preventDefault()} onDrop={(e) => handleDropOnFolder(e, folder.id)}>
        <div className="group flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs text-[var(--text-muted)] hover:bg-[var(--bg-hover)]">
          <button onClick={() => toggleFolder(folder.id)} className="flex items-center gap-1 flex-1 min-w-0 text-left">
            <ChevronRight className={`w-3 h-3 transition-transform ${folder.collapsed ? '' : 'rotate-90'}`} />
            {folder.collapsed ? <Folder className="w-3.5 h-3.5" /> : <FolderOpen className="w-3.5 h-3.5" />}
            <span className="text-xs mr-0.5">{(() => { const n = folder.name.toLowerCase(); if (n.includes('bug')||n.includes('fix')) return '🐛'; if (n.includes('feat')||n.includes('feature')) return '✨'; if (n.includes('doc')) return '📝'; if (n.includes('test')) return '🧪'; if (n.includes('urgent')||n.includes('critical')) return '🔥'; if (n.includes('research')||n.includes('investigat')) return '🔬'; if (n.includes('idea')||n.includes('brainstorm')) return '💡'; if (n.includes('archive')||n.includes('old')) return '📦'; return '📁'; })()}</span>
            <span className="truncate font-medium">{folder.name}</span>
            <span className="text-[10px] opacity-70">{items.length}</span>
          </button>
          <button onClick={() => renameFolder(folder)} className="opacity-0 group-hover:opacity-100 hover:text-[var(--accent)] p-0.5" title="Rename folder"><Pencil className="w-3 h-3" /></button>
          <button onClick={() => deleteFolder(folder)} className="opacity-0 group-hover:opacity-100 hover:text-[var(--danger)] p-0.5" title="Delete folder"><Trash2 className="w-3 h-3" /></button>
        </div>
        {!folder.collapsed && <div className="pl-3 space-y-0.5">{items.length > 0 ? items.map(sessionRow) : <p className="text-[10px] text-[var(--text-muted)] italic px-2 py-1">Empty folder</p>}</div>}
      </div>
    })}
    {looseSessions.length > 0 && (
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => handleDropOnFolder(e, null)} className="space-y-0.5 pt-1">
        {folders.length > 0 && <p className="px-2 py-1 text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-mono">Unfiled</p>}
        {looseSessions.map(sessionRow)}
      </div>
    )}
  </>
}

function NavItem({ icon, label, active, onClick }: { icon: string; label: string; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick}
      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-full text-sm transition-all ${
        active
          ? 'bg-[var(--accent-subtle)] text-[var(--accent)] shadow-sm'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
      }`}>
      <span className="material-symbols-outlined text-lg" style={active ? { fontVariationSettings: "'FILL' 1" } : undefined}>
        {icon}
      </span>
      <span className="font-medium">{label}</span>
    </button>
  )
}
