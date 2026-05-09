import { useCallback, useRef, useEffect, useState } from 'react'
import { GripVertical } from 'lucide-react'

interface ResizableHandleProps {
  direction: 'horizontal' | 'vertical'
  onResize: (delta: number) => void
  className?: string
}

export default function ResizableHandle({ direction, onResize, className = '' }: ResizableHandleProps) {
  const dragging = useRef(false)
  const startPos = useRef(0)
  const [active, setActive] = useState(false)

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragging.current = true
    startPos.current = direction === 'horizontal' ? e.clientX : e.clientY
    setActive(true)
  }, [direction])

  useEffect(() => {
    if (!active) return

    const handleMouseMove = (e: MouseEvent) => {
      if (!dragging.current) return
      const currentPos = direction === 'horizontal' ? e.clientX : e.clientY
      const delta = currentPos - startPos.current
      onResize(delta)
    }

    const handleMouseUp = () => {
      dragging.current = false
      setActive(false)
    }

    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mouseup', handleMouseUp)
    document.body.style.cursor = direction === 'horizontal' ? 'col-resize' : 'row-resize'
    document.body.style.userSelect = 'none'

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mouseup', handleMouseUp)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
  }, [active, direction, onResize])

  return (
    <div
      className={`group flex items-center justify-center transition-colors select-none ${
        direction === 'horizontal'
          ? 'w-1.5 cursor-col-resize hover:w-2 hover:bg-[var(--accent)]/10 active:bg-[var(--accent)]/15'
          : 'h-1.5 cursor-row-resize hover:h-2 hover:bg-[var(--accent)]/10 active:bg-[var(--accent)]/15'
      } ${active ? 'bg-[var(--accent)]/15' : ''} ${className}`}
      onMouseDown={handleMouseDown}
    >
      <div className={`flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity ${
        direction === 'horizontal' ? 'px-0.5' : 'py-0.5'
      }`}>
        <GripVertical className={`text-[var(--text-muted)] ${direction === 'vertical' ? 'rotate-90' : ''}`} size={12} />
      </div>
    </div>
  )
}
