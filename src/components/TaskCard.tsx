import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { type Task } from '../types/multiagent'
import { PRIORITY_LABELS, PRIORITY_COLORS } from '../types/multiagent'
import { GripVertical, Clock, Pencil, Trash2 } from 'lucide-react'

export default function TaskCard({ task, isDragging, onEdit, onDelete }: { task: Task; isDragging?: boolean; onEdit?: (task: Task) => void; onDelete?: (task: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging: isSorting } = useSortable({ id: task.id })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  if (isDragging) {
    return (
      <div className="bg-[var(--bg-secondary)] rounded-xl border-2 border-[var(--accent)] p-3 shadow-xl">
        <CardContent task={task} onEdit={onEdit} onDelete={onDelete} />
      </div>
    )
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-[var(--bg-secondary)] rounded-xl border border-[var(--border)] p-3 shadow-sm group ${
        isSorting ? 'opacity-50' : 'hover:border-[var(--accent)]/50'
      } transition-all`}
    >
      <div className="flex items-start gap-2">
        {/* Drag handle */}
        <div {...attributes} {...listeners} className="mt-0.5 cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
          <GripVertical className="w-3.5 h-3.5" />
        </div>
        <div className="flex-1 min-w-0">
          <CardContent task={task} onEdit={onEdit} onDelete={onDelete} />
        </div>
      </div>
    </div>
  )
}

function CardContent({ task, onEdit, onDelete }: { task: Task; onEdit?: (task: Task) => void; onDelete?: (task: Task) => void }) {
  const daysSinceCreated = Math.floor((Date.now() - new Date(task.created_at).getTime()) / 86400000)

  return (
    <>
      {/* Title */}
      <h3 className="text-sm font-medium text-[var(--text-primary)] leading-snug mb-1.5 line-clamp-2">
        {task.title}
      </h3>

      {/* Description preview */}
      {task.description && (
        <p className="text-xs text-[var(--text-muted)] line-clamp-2 mb-2">{task.description}</p>
      )}

      {/* Tags */}
      {task.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {task.tags.map((tag) => (
            <span key={tag} className="px-1.5 py-0.5 rounded text-[10px] bg-[var(--bg-tertiary)] text-[var(--text-muted)]">
              {tag}
            </span>
          ))}
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center gap-2 mt-1">
        {/* Priority badge */}
        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium"
          style={{ backgroundColor: PRIORITY_COLORS[task.priority] + '20', color: PRIORITY_COLORS[task.priority] }}>
          {PRIORITY_LABELS[task.priority]}
        </span>

        {/* Age */}
        <span className="flex items-center gap-0.5 text-[10px] text-[var(--text-muted)]">
          <Clock className="w-2.5 h-2.5" />
          {daysSinceCreated === 0 ? 'today' : `${daysSinceCreated}d`}
        </span>

        {/* Assignee */}
        {task.assignee_profile && (
          <span className="text-[10px] text-[var(--accent)] ml-auto">{task.assignee_profile}</span>
        )}

        {/* Edit / Delete */}
        <div className="flex items-center gap-0.5 ml-auto opacity-0 group-hover:opacity-100 transition-opacity">
          {onEdit && (
            <button onClick={(e) => { e.stopPropagation(); onEdit(task) }}
              className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors"
              title="Edit task">
              <Pencil className="w-3 h-3" />
            </button>
          )}
          {onDelete && (
            <button onClick={(e) => { e.stopPropagation(); onDelete(task) }}
              className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--text-muted)] hover:text-[var(--danger)] transition-colors"
              title="Delete task">
              <Trash2 className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Dependencies */}
      {(task.parent_ids.length > 0 || task.child_ids.length > 0) && (
        <div className="flex items-center gap-2 mt-1.5 text-[10px] text-[var(--text-muted)]">
          {task.parent_ids.length > 0 && <span>⛓️ {task.parent_ids.length} parent{task.parent_ids.length > 1 ? 's' : ''}</span>}
          {task.child_ids.length > 0 && <span>🔄 {task.child_ids.length} child{task.child_ids.length > 1 ? 'ren' : ''}</span>}
        </div>
      )}
    </>
  )
}
