import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { type Task, type TaskStatus } from '../types/multiagent'
import TaskCard from './TaskCard'

interface ColumnDef {
  id: TaskStatus
  title: string
  color: string
}

export default function TaskColumn({ column, tasks, onEdit, onDelete, onRun, onArchive, onStop, onClick }: { column: ColumnDef; tasks: Task[]; onEdit?: (task: Task) => void; onDelete?: (task: Task) => void; onRun?: (task: Task) => void; onArchive?: (task: Task) => void; onStop?: (task: Task) => void; onClick?: (task: Task) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: column.id })

  return (
    <div className="flex-1 min-w-[220px] max-w-[320px] flex flex-col">
      {/* Column header */}
      <div className="flex items-center justify-between mb-2 px-1">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: column.color }} />
          <span className="text-xs font-medium text-[var(--text-secondary)]">{column.title}</span>
        </div>
        <span className="text-[11px] text-[var(--text-muted)]">{tasks.length}</span>
      </div>

      {/* Column body */}
      <div
        ref={setNodeRef}
        className={`flex-1 rounded-xl border border-dashed p-2 space-y-2 overflow-y-auto transition-colors ${
          isOver
            ? 'border-[var(--accent)] bg-[var(--accent)]/5'
            : 'border-[var(--border)] bg-[var(--bg-secondary)]/50'
        }`}
      >
        <SortableContext items={tasks.map(t => t.id)} strategy={verticalListSortingStrategy}>
          {tasks.length === 0 && (
            <div className="flex items-center justify-center h-20 text-[11px] text-[var(--text-muted)]">
              Drop tasks here
            </div>
          )}
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} onEdit={onEdit} onDelete={onDelete} onRun={onRun} onArchive={onArchive} onStop={onStop} onClick={onClick} />
          ))}
        </SortableContext>
      </div>
    </div>
  )
}
