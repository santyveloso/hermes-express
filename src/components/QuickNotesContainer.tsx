import { useState, useRef, useCallback, useEffect } from 'react'
import QuickNotes from './QuickNotes'
import { GripHorizontal } from 'lucide-react'

interface QuickNotesContainerProps {
  onSendToChat: (text: string) => void
}

export default function QuickNotesContainer({ onSendToChat }: QuickNotesContainerProps) {
  const [notesHeight, setNotesHeight] = useState(() => {
    try {
      const saved = localStorage.getItem('hermes-desktop-notes-height')
      return saved ? parseInt(saved, 10) : 220
    } catch {
      return 220
    }
  })
  const dragRef = useRef(false)
  const startY = useRef(0)
  const startH = useRef(0)
  const heightRef = useRef(notesHeight)
  const [dragging, setDragging] = useState(false)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragRef.current = true
    startY.current = e.clientY
    startH.current = notesHeight
    heightRef.current = notesHeight
    setDragging(true)
  }, [notesHeight])

  useEffect(() => {
    if (!dragging) return
    const handleMove = (e: MouseEvent) => {
      if (!dragRef.current) return
      const delta = startY.current - e.clientY
      const newH = Math.max(100, Math.min(500, startH.current + delta))
      setNotesHeight(newH)
      heightRef.current = newH
    }
    const handleUp = () => {
      dragRef.current = false
      setDragging(false)
      // persist height from ref (always latest, not stale state)
      try {
        localStorage.setItem('hermes-desktop-notes-height', String(heightRef.current))
      } catch {}
    }
    document.addEventListener('mousemove', handleMove)
    document.addEventListener('mouseup', handleUp)
    document.body.style.cursor = 'row-resize'
    document.body.style.userSelect = 'none'
    return () => {
      document.removeEventListener('mousemove', handleMove)
      document.removeEventListener('mouseup', handleUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [dragging])

  return (
    <div className="border-t border-[var(--border)] shrink-0 flex flex-col" style={{ height: notesHeight + 'px' }}>
      {/* Drag handle at top of quick notes */}
      <div
        className={`flex items-center justify-center h-2 cursor-row-resize hover:bg-[var(--accent)]/10 active:bg-[var(--accent)]/15 transition-colors shrink-0 ${dragging ? 'bg-[var(--accent)]/15' : ''}`}
        onMouseDown={handleMouseDown}
      >
        <div className={`flex items-center justify-center ${dragging ? 'opacity-100' : 'opacity-0 hover:opacity-100'} transition-opacity`}>
          <GripHorizontal className="text-[var(--text-muted)]" size={10} />
        </div>
      </div>
      <div className="flex-1 min-h-0">
        <QuickNotes onSendToChat={onSendToChat} />
      </div>
    </div>
  )
}
