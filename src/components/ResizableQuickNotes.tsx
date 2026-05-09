import { useState, useRef, useCallback, useEffect } from 'react'
import { GripHorizontal } from 'lucide-react'
import QuickNotes from './QuickNotes'

interface ResizableQuickNotesProps {
  onSendToChat: (text: string) => void
}

export default function ResizableQuickNotes({ onSendToChat }: ResizableQuickNotesProps) {
  const [notesHeight, setNotesHeight] = useState(180)
  const dragRef = useRef(false)
  const startY = useRef(0)
  const startH = useRef(0)
  const [dragging, setDragging] = useState(false)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragRef.current = true
    startY.current = e.clientY
    startH.current = notesHeight
    setDragging(true)
  }, [notesHeight])

  useEffect(() => {
    if (!dragging) return
    const handleMove = (e: MouseEvent) => {
      if (!dragRef.current) return
      const delta = startY.current - e.clientY
      const newH = Math.max(60, Math.min(400, startH.current + delta))
      setNotesHeight(newH)
    }
    const handleUp = () => {
      dragRef.current = false
      setDragging(false)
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
    <div className="border-t border-[var(--border)] shrink-0" style={{ height: notesHeight + 'px' }}>
      <div
        className={`flex items-center justify-center h-2 cursor-row-resize hover:bg-[var(--accent)]/10 active:bg-[var(--accent)]/15 transition-colors ${dragging ? 'bg-[var(--accent)]/15' : ''}`}
        onMouseDown={handleMouseDown}
      >
        <div className={`flex items-center justify-center ${dragging ? 'opacity-100' : 'opacity-0 hover:opacity-100'} transition-opacity`}>
          <GripHorizontal className="text-[var(--text-muted)]" size={10} />
        </div>
      </div>
      <div className="h-[calc(100%-8px)] overflow-hidden">
        <QuickNotes onSendToChat={onSendToChat} />
      </div>
    </div>
  )
}
