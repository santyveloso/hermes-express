import { useState } from 'react'
import { type TaskStatus, type TaskPriority, type Task } from '../types/multiagent'
import { useAgentsStore } from '../stores/agentsStore'
import { X, Bot } from 'lucide-react'

interface TaskFormProps {
  onSubmit: (data: Partial<Task>) => void
  onClose: () => void
  initial?: Partial<Task>
}

export default function TaskForm({ onSubmit, onClose, initial }: TaskFormProps) {
  const { agents } = useAgentsStore()
  const [title, setTitle] = useState(initial?.title || '')
  const [description, setDescription] = useState(initial?.description || '')
  const [status, setStatus] = useState<TaskStatus>(initial?.status || 'todo')
  const [priority, setPriority] = useState<TaskPriority>(initial?.priority || 'medium')
  const [assignee, setAssignee] = useState(initial?.assignee_profile || '')
  const [tagsInput, setTagsInput] = useState((initial?.tags || []).join(', '))

  const availableAgents = agents.filter(a => a.status !== 'stopped')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const tags = tagsInput.split(',').map(t => t.trim()).filter(Boolean)
    onSubmit({ title: title.trim(), description, status, priority, assignee_profile: assignee || undefined, tags })
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border)] p-5 w-[420px] shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-medium text-[var(--text-primary)]">{initial ? 'Edit Task' : 'New Task'}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <InputField label="Title" value={title} onChange={setTitle} placeholder="What needs to be done?" autoFocus />
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">Description</label>
            <textarea value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder="Details, context, acceptance criteria..."
              rows={3}
              className="w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)] resize-none" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <SelectField label="Status" value={status} onChange={setStatus}
              options={[
                { value: 'todo', label: 'To Do' },
                { value: 'ready', label: 'Ready' },
                { value: 'in_progress', label: 'In Progress' },
                { value: 'review', label: 'Review' },
                { value: 'done', label: 'Done' },
              ]} />
            <SelectField label="Priority" value={priority} onChange={setPriority}
              options={[
                { value: 'low', label: 'Low' },
                { value: 'medium', label: 'Medium' },
                { value: 'high', label: 'High' },
                { value: 'critical', label: 'Critical' },
              ]} />
          </div>

          {/* Agent Assignee */}
          <div>
            <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
              <span className="flex items-center gap-1">
                <Bot className="w-3 h-3" /> Assignee Agent
              </span>
            </label>
            <select value={assignee} onChange={(e) => setAssignee(e.target.value)}
              className="w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">
              <option value="">Auto-assign (no preference)</option>
              {availableAgents.map((a) => (
                <option key={a.id} value={a.profile}>
                  {a.persona?.emoji || '🤖'} {a.name} ({a.profile}) — {a.status}
                </option>
              ))}
            </select>
            <p className="text-[10px] text-[var(--text-muted)] mt-1">
              {availableAgents.length === 0
                ? 'No agents available — add agents in the Agent Pool'
                : `${availableAgents.length} agent(s) available`}
            </p>
          </div>

          {/* Agent quick select chips */}
          {availableAgents.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {availableAgents.slice(0, 6).map((a) => (
                <button key={a.id} type="button"
                  onClick={() => setAssignee(a.profile === assignee ? '' : a.profile)}
                  className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] border transition-colors ${
                    assignee === a.profile
                      ? 'border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]'
                      : 'border-[var(--border)] bg-[var(--bg-primary)] text-[var(--text-muted)] hover:border-[var(--accent)]/30'
                  }`}>
                  {a.persona?.emoji || '🤖'} {a.name}
                </button>
              ))}
            </div>
          )}

          <InputField label="Tags (comma-separated)" value={tagsInput} onChange={setTagsInput} placeholder="auth, api, fastapi" />

          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={!title.trim()}
              className="flex-1 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors">
              {initial ? 'Update Task' : 'Create Task'}
            </button>
            <button type="button" onClick={onClose}
              className="px-4 py-2 rounded-lg bg-[var(--bg-tertiary)] text-[var(--text-secondary)] text-sm hover:bg-[var(--bg-hover)] transition-colors">
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function InputField({ label, value, onChange, placeholder, autoFocus }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; autoFocus?: boolean
}) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{label}</label>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoFocus={autoFocus}
        className="w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]" />
    </div>
  )
}

function SelectField({ label, value, onChange, options }: {
  label: string; value: string; onChange: (v: any) => void; options: { value: string; label: string }[]
}) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className="w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}
