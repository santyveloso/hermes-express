import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { type Task } from '../types/multiagent'
import { PRIORITY_LABELS, PRIORITY_COLORS } from '../types/multiagent'
import { useTasksStore } from '../stores/tasksStore'
import { GripVertical, Clock, Pencil, Trash2, Play, CheckCircle2, Archive, Square } from 'lucide-react'

// Edit locking rules from UX research
function canEdit(task: Task): boolean {
  return task.status === 'todo' || task.status === 'ready'
}

function canDelete(task: Task): boolean {
  return task.status === 'todo' || task.status === 'ready' || task.status === 'done'
}

function canRun(task: Task): boolean {
  return task.status !== 'in_progress' && task.status !== 'done'
}

function canShowPriorityEdit(task: Task): boolean {
  return task.status === 'in_progress'
}

function canStop(task: Task): boolean {
  return task.status === 'in_progress'
}

export default function TaskCard({ task, isDragging, onEdit, onDelete, onRun, onArchive, onStop, onClick }: { task: Task; isDragging?: boolean; onEdit?: (task: Task) => void; onDelete?: (task: Task) => void; onRun?: (task: Task) => void; onArchive?: (task: Task) => void; onStop?: (task: Task) => void; onClick?: (task: Task) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging: isSorting } = useSortable({ id: task.id })
  const animationTaskId = useTasksStore(s => s.animationTaskId)
  const isAnimating = animationTaskId === task.id

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  if (isDragging) {
    return (
      <div className="bg-[var(--bg-secondary)] rounded-xl border-2 border-[var(--accent)] p-3 shadow-xl">
        <CardContent task={task} onEdit={canEdit(task) ? onEdit : undefined} onDelete={canDelete(task) ? onDelete : undefined} onRun={canRun(task) ? onRun : undefined} onArchive={task.status === 'done' ? onArchive : undefined} onStop={canStop(task) ? onStop : undefined} />
      </div>
    )
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`bg-[var(--bg-secondary)] rounded-xl border p-3 shadow-sm group transition-all ${
        isAnimating
          ? 'animate-success-flash border-[var(--success)]'
          : task.status === 'in_progress'
          ? 'border-[var(--accent)]/40 hover:border-[var(--accent)]/60 animate-pulse-border'
          : task.status === 'done'
          ? 'border-[var(--success)]/20 hover:border-[var(--success)]/40 opacity-80'
          : task.status === 'review'
          ? 'border-[#ffd600]/30 hover:border-[#ffd600]/50'
          : 'border-[var(--border)] hover:border-[var(--accent)]/50'
      }`}
    >
      <div className="flex items-start gap-2">
        {/* Drag handle */}
        <div {...attributes} {...listeners} className="mt-0.5 cursor-grab active:cursor-grabbing text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
          <GripVertical className="w-3.5 h-3.5" />
        </div>
        <div className="flex-1 min-w-0 cursor-pointer" onClick={() => onClick?.(task)}>
          <CardContent task={task} onEdit={canEdit(task) ? onEdit : undefined} onDelete={canDelete(task) ? onDelete : undefined} onRun={canRun(task) ? onRun : undefined} onArchive={task.status === 'done' ? onArchive : undefined} onStop={canStop(task) ? onStop : undefined} />
        </div>
      </div>
    </div>
  )
}

function CardContent({ task, onEdit, onDelete, onRun, onArchive, onStop }: { task: Task; onEdit?: (task: Task) => void; onDelete?: (task: Task) => void; onRun?: (task: Task) => void; onArchive?: (task: Task) => void; onStop?: (task: Task) => void }) {
  const daysSinceCreated = Math.floor((Date.now() - new Date(task.created_at).getTime()) / 86400000)
  const animationTaskId = useTasksStore(s => s.animationTaskId)
  const isAnimating = animationTaskId === task.id

  return (
    <>
      {/* Title with task number */}
      <h3 className="text-sm font-medium text-[var(--text-primary)] leading-snug mb-1.5 line-clamp-2 flex items-center gap-1.5">
        {isAnimating ? (
          <CheckCircle2 className="w-4 h-4 text-[var(--success)] animate-bounce" />
        ) : task.status === 'done' ? (
          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />
        ) : null}
        {task.task_number && (
          <span className="text-[10px] text-[var(--text-muted)] font-mono">#{task.task_number}</span>
        )}
        <span className={isAnimating ? 'text-[var(--success)]' : ''}>{task.title}</span>
      </h3>

      {/* Description preview — visible in every column */}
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
        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium cursor-default"
          style={{ backgroundColor: PRIORITY_COLORS[task.priority] + '20', color: PRIORITY_COLORS[task.priority] }}>
          {PRIORITY_LABELS[task.priority]}
        </span>

        {/* Age */}
        <span className="flex items-center gap-0.5 text-[10px] text-[var(--text-muted)]">
          <Clock className="w-2.5 h-2.5" />
          {daysSinceCreated === 0 ? 'today' : `${daysSinceCreated}d`}
        </span>

        {/* Status badge */}
        {task.status === 'in_progress' && (
          <span className="text-[10px] text-[var(--accent)] flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] animate-pulse" />
            Running
          </span>
        )}
        {task.status === 'done' && (
          <span className="text-[10px] text-[var(--success)]">✅ Done</span>
        )}
        {task.status === 'review' && (
          <span className="text-[10px] text-[#ffd600]">🔍 Review</span>
        )}

        {/* Assignee */}
        {task.assignee_profiles && task.assignee_profiles.length > 1 ? (
          <div className="flex items-center gap-0.5 ml-auto">
            {task.assignee_profiles.slice(0, 3).map((p, i) => (
              <span key={i} className="text-[10px] text-[var(--accent)]">{i > 0 ? ', ' : ''}{p}</span>
            ))}
            {task.assignee_profiles.length > 3 && (
              <span className="text-[10px] text-[var(--text-muted)]">+{task.assignee_profiles.length - 3}</span>
            )}
          </div>
        ) : task.assignee_profile ? (
          <span className="text-[10px] text-[var(--accent)] ml-auto">{task.assignee_profile}</span>
        ) : null}

        {/* Edit / Delete / Run — hover group for non-done, non-in-progress; archive for done; stop for in-progress */}
        {task.status === 'done' && onArchive ? (
          <button onClick={(e) => { e.stopPropagation(); onArchive(task) }}
            className="ml-auto flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--success)]/10 border border-[var(--success)]/30 text-[var(--success)] text-[10px] font-medium hover:bg-[var(--success)]/20 hover:border-[var(--success)]/50 transition-colors"
            title="Quick archive">
            <Archive className="w-3 h-3" />
            Archive
          </button>
        ) : task.status === 'in_progress' && onStop ? (
          <button onClick={(e) => { e.stopPropagation(); onStop(task) }}
            className="ml-auto p-1 rounded-md bg-[var(--danger)]/10 border border-[var(--danger)]/30 text-[var(--danger)] hover:bg-[var(--danger)]/20 hover:border-[var(--danger)]/50 transition-colors"
            title="Stop and cancel task"
            aria-label="Stop and cancel task">
            <Square className="w-3 h-3" />
          </button>
        ) : (onRun || onEdit || onDelete) ? (
          <div className="flex items-center gap-0.5 ml-auto opacity-0 group-hover:opacity-100 transition-opacity">
            {onRun && (
              <button onClick={(e) => { e.stopPropagation(); onRun(task) }}
                className="p-1 rounded hover:bg-[var(--bg-tertiary)] text-[var(--success)] hover:text-[var(--success)] transition-colors"
                title="Advance task">
                <Play className="w-3 h-3" />
              </button>
            )}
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
                title={task.status === 'done' ? 'Archive task' : 'Delete task'}>
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        ) : null}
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
