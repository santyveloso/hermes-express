import { useState, useRef } from 'react'
import { Plus, X, Lightbulb, Pencil, Check } from 'lucide-react'
import { useNotesStore } from '../stores/notesStore'

interface QuickNotesProps {
  onSendToChat?: (text: string) => void
}

export default function QuickNotes({ onSendToChat }: QuickNotesProps) {
  const { notes, addNote, deleteNote, editNote } = useNotesStore()
  const [input, setInput] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const editInputRef = useRef<HTMLInputElement>(null)

  const handleAdd = () => {
    if (!input.trim()) return
    addNote(input)
    setInput('')
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleAdd()
    }
  }

  const startEditing = (id: string, text: string) => {
    setEditingId(id)
    setEditText(text)
    requestAnimationFrame(() => {
      editInputRef.current?.focus()
      editInputRef.current?.select()
    })
  }

  const confirmEdit = () => {
    if (editingId && editText.trim()) {
      editNote(editingId, editText)
    }
    setEditingId(null)
  }

  const cancelEdit = () => {
    setEditingId(null)
  }

  const formatTime = (ts: number) => {
    const d = new Date(ts)
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-1.5 px-2 py-1 shrink-0">
        <Lightbulb className="w-3 h-3 text-[var(--text-muted)]" />
        <span className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-wider">
          Quick Notes
        </span>
        <span className="text-[9px] text-[var(--text-muted)] ml-auto">
          {notes.length}
        </span>
      </div>

      {/* Input row */}
      <div className="flex items-center gap-1 px-2 pb-2 shrink-0">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Capture an idea..."
          className="flex-1 bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-2 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)] transition-colors"
        />
        <button
          onClick={handleAdd}
          disabled={!input.trim()}
          className="p-1.5 rounded-lg bg-[var(--accent)] text-white disabled:opacity-40 hover:bg-[var(--accent-hover)] transition-colors"
        >
          <Plus className="w-3 h-3" />
        </button>
      </div>

      {/* Scrollable notes list */}
      <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-1">
        {notes.length === 0 && (
          <p className="text-[10px] text-[var(--text-muted)] text-center py-4">
            No quick notes yet
          </p>
        )}
        {notes.map((note) => (
          <div
            key={note.id}
            className="group flex items-start gap-1 bg-[var(--bg-primary)] rounded-lg p-2"
          >
            {editingId === note.id ? (
              <div className="flex-1 flex items-center gap-1">
                <input
                  ref={editInputRef}
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); confirmEdit() }
                    if (e.key === 'Escape') cancelEdit()
                  }}
                  onBlur={confirmEdit}
                  className="flex-1 bg-[var(--bg-surface)] border border-[var(--border)] rounded px-1.5 py-0.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  onClick={confirmEdit}
                  className="p-0.5 hover:text-[var(--accent)] transition-colors"
                >
                  <Check className="w-2.5 h-2.5" />
                </button>
              </div>
            ) : (
              <>
                <p
                  className="flex-1 text-xs text-[var(--text-secondary)] leading-relaxed cursor-pointer hover:text-[var(--text-primary)] line-clamp-2"
                  onClick={() => onSendToChat?.(note.text)}
                  title="Click to send to chat"
                >
                  {note.text}
                </p>
                <div className="flex items-center gap-0.5 shrink-0">
                  <span className="text-[9px] text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity">
                    {formatTime(note.timestamp)}
                  </span>
                  <button
                    onClick={() => startEditing(note.id, note.text)}
                    className="opacity-0 group-hover:opacity-100 hover:text-[var(--accent)] transition-all p-0.5"
                    title="Edit note"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                  <button
                    onClick={() => deleteNote(note.id)}
                    className="opacity-0 group-hover:opacity-100 hover:text-[var(--danger)] transition-all p-0.5"
                    title="Delete note"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
