import { useEffect, useMemo, useState } from 'react'
import { AlertCircle, CalendarClock, Plus, RefreshCw, Clock } from 'lucide-react'
import { useCronStore } from '../stores/cronStore'
import type { CronJob, CronJobInput } from '../lib/cron'
import CronJobCard from './CronJobCard'
import CronJobForm from './CronJobForm'
import EmptyState from './EmptyState'
import { t } from '../lib/i18n'

export default function CronJobs() {
  const { jobs, loading, error, busyIds, fetchJobs, createJob, updateJob, deleteJob, pauseJob, resumeJob, runJob } = useCronStore()
  const [showForm, setShowForm] = useState(false)
  const [editingJob, setEditingJob] = useState<CronJob | null>(null)

  useEffect(() => {
    fetchJobs()
  }, [fetchJobs])

  const stats = useMemo(() => {
    const active = jobs.filter((job) => job.active ?? job.status?.toLowerCase() === 'active').length
    return { total: jobs.length, active, paused: jobs.length - active }
  }, [jobs])

  const handleDelete = async (id: string) => {
    const ok = window.confirm(`Delete cron job ${id}? This cannot be undone.`)
    if (!ok) return
    await deleteJob(id)
  }

  const handleSubmit = async (input: CronJobInput) => {
    if (editingJob) return updateJob(editingJob.id, input)
    return createJob(input)
  }

  const closeForm = () => {
    setShowForm(false)
    setEditingJob(null)
  }

  return (
    <div className="h-full flex flex-col bg-[var(--bg-primary)]">
      <div className="flex items-center justify-between px-4 py-2 border-b border-[var(--border)] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[var(--accent)]/10 text-[var(--accent)] flex items-center justify-center shrink-0">
            <CalendarClock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-medium text-[var(--text-primary)]">Cron Jobs</h1>
            <p className="text-[11px] text-[var(--text-muted)] truncate">
              {stats.total} total · {stats.active} active · {stats.paused} paused
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => fetchJobs()} disabled={loading}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border)] text-[var(--text-secondary)] text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50 transition-colors">
            <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button onClick={() => setShowForm(true)}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[var(--accent)] text-white text-xs font-medium hover:bg-[var(--accent-hover)] transition-colors">
            <Plus className="w-3 h-3" /> New Job
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-4 mt-4 rounded-xl border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-3 flex items-start gap-2 text-sm text-[var(--danger)]">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-medium">Cron request failed</p>
            <p className="text-xs opacity-90 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4">
        {loading && jobs.length === 0 ? (
          <div className="h-full flex items-center justify-center text-sm text-[var(--text-muted)]">
            <RefreshCw className="w-4 h-4 animate-spin mr-2" /> Loading cron jobs...
          </div>
        ) : jobs.length === 0 ? (
          <EmptyState
            icon={<Clock className="w-7 h-7" />}
            title="No cron jobs yet"
            description="Schedule recurring Hermes runs for reports, watchdogs, sync jobs, and maintenance."
            action={{ label: 'Create first job', onClick: () => setShowForm(true) }}
            examples={[
              {
                label: 'Daily morning report at 8 AM',
                onClick: () => createJob({ name: 'Daily Morning Report', schedule: '0 8 * * *', prompt: 'Generate daily summary report' }),
              },
              {
                label: 'Weekly digest every Monday',
                onClick: () => createJob({ name: 'Weekly Digest', schedule: '0 9 * * 1', prompt: 'Compile weekly digest of completed tasks' }),
              },
              {
                label: 'Hourly health check',
                onClick: () => createJob({ name: 'Hourly Health Check', schedule: '0 * * * *', prompt: 'Run system health check and report status' }),
              },
            ]}
          />
        ) : (
          <div className="grid gap-3 max-w-6xl mx-auto">
            {jobs.map((job) => (
              <CronJobCard key={job.id} job={job} busy={busyIds[job.id]}
                onRun={runJob}
                onPause={pauseJob}
                onResume={resumeJob}
                onDelete={handleDelete}
                onEdit={(selectedJob) => setEditingJob(selectedJob)} />
            ))}
          </div>
        )}
      </div>

      {(showForm || editingJob) && (
        <CronJobForm
          initial={editingJob || undefined}
          onSubmit={handleSubmit}
          onClose={closeForm}
        />
      )}
    </div>
  )
}
