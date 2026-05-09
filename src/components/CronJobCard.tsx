import { Clock, Edit3, Pause, Play, RotateCw, Trash2 } from 'lucide-react'
import type { CronJob } from '../lib/cron'

interface CronJobCardProps {
  job: CronJob
  busy?: boolean
  onRun: (id: string) => void
  onPause: (id: string) => void
  onResume: (id: string) => void
  onDelete: (id: string) => void
  onEdit: (job: CronJob) => void
}

function valueOrDash(value?: string | null) {
  return value && value.trim() ? value : '—'
}

export default function CronJobCard({ job, busy, onRun, onPause, onResume, onDelete, onEdit }: CronJobCardProps) {
  const active = job.active ?? job.status?.toLowerCase() === 'active'
  const name = job.name || job.id

  return (
    <div className="group rounded-2xl border border-[var(--border)] bg-[var(--bg-secondary)]/80 p-4 shadow-sm hover:border-[var(--accent)]/30 transition-colors">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`w-2 h-2 rounded-full shrink-0 ${active ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]'}`} />
            <h3 className="text-sm font-medium text-[var(--text-primary)] truncate">{name}</h3>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
              active ? 'bg-[var(--success)]/10 text-[var(--success)]' : 'bg-[var(--bg-tertiary)] text-[var(--text-muted)]'
            }`}>
              {job.status || (active ? 'active' : 'paused')}
            </span>
          </div>
          <p className="text-[10px] text-[var(--text-muted)] font-mono mt-1 truncate">{job.id}</p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <IconButton label="Run now" disabled={busy} onClick={() => onRun(job.id)}><Play className="w-3.5 h-3.5" /></IconButton>
          {active ? (
            <IconButton label="Pause" disabled={busy} onClick={() => onPause(job.id)}><Pause className="w-3.5 h-3.5" /></IconButton>
          ) : (
            <IconButton label="Resume" disabled={busy} onClick={() => onResume(job.id)}><RotateCw className="w-3.5 h-3.5" /></IconButton>
          )}
          <IconButton label="Edit" disabled={busy} onClick={() => onEdit(job)}><Edit3 className="w-3.5 h-3.5" /></IconButton>
          <IconButton label="Delete" danger disabled={busy} onClick={() => onDelete(job.id)}><Trash2 className="w-3.5 h-3.5" /></IconButton>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
        <Meta label="Schedule" value={valueOrDash(job.schedule)} mono />
        <Meta label="Repeat" value={valueOrDash(job.repeat)} />
        <Meta label="Next run" value={valueOrDash(job.next_run)} />
        <Meta label="Last run" value={job.last_run ? `${job.last_run}${job.last_status ? ` · ${job.last_status}` : ''}` : '—'} />
      </div>

      {(job.deliver || job.skills?.length || job.script) && (
        <div className="flex flex-wrap items-center gap-2 mt-3 text-[10px] text-[var(--text-muted)]">
          {job.deliver && <span className="px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)]">deliver: {job.deliver}</span>}
          {job.script && <span className="px-2 py-1 rounded-lg bg-[var(--bg-primary)] border border-[var(--border)]">script: {job.script}</span>}
          {job.skills?.map((skill) => (
            <span key={skill} className="px-2 py-1 rounded-lg bg-[var(--accent)]/10 text-[var(--accent)] border border-[var(--accent)]/20">{skill}</span>
          ))}
        </div>
      )}

      {busy && (
        <div className="mt-3 flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
          <Clock className="w-3 h-3 animate-pulse" /> Working...
        </div>
      )}
    </div>
  )
}

function Meta({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-mono">{label}</p>
      <p className={`text-xs text-[var(--text-secondary)] truncate mt-0.5 ${mono ? 'font-mono' : ''}`}>{value}</p>
    </div>
  )
}

function IconButton({ label, disabled, danger, onClick, children }: {
  label: string
  disabled?: boolean
  danger?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button type="button" title={label} disabled={disabled} onClick={onClick}
      className={`p-2 rounded-lg transition-colors disabled:opacity-40 ${
        danger
          ? 'text-[var(--text-muted)] hover:text-[var(--danger)] hover:bg-[var(--danger)]/10'
          : 'text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--bg-hover)]'
      }`}>
      {children}
    </button>
  )
}
