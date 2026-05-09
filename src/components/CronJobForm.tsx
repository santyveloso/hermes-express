import { useState } from 'react'
import { X } from 'lucide-react'
import type { CronJob, CronJobInput } from '../lib/cron'

interface CronJobFormProps {
  initial?: CronJob
  onSubmit: (input: CronJobInput) => Promise<boolean> | boolean
  onClose: () => void
}

const schedulePresets = [
  { label: 'Every 30 minutes', value: '*/30 * * * *' },
  { label: 'Every 2 hours', value: '0 */2 * * *' },
  { label: 'Every 4 hours', value: '0 */4 * * *' },
  { label: 'Every 6 hours', value: '0 */6 * * *' },
  { label: 'Daily at midnight', value: '0 0 * * *' },
  { label: 'Daily at 8 AM', value: '0 8 * * *' },
  { label: 'Weekdays at 9 AM', value: '0 9 * * 1-5' },
]

export default function CronJobForm({ initial, onSubmit, onClose }: CronJobFormProps) {
  const [name, setName] = useState(initial?.name || '')
  const [schedule, setSchedule] = useState(initial?.schedule || schedulePresets[1].value)
  const [prompt, setPrompt] = useState('')
  const [deliver, setDeliver] = useState(initial?.deliver || 'local')
  const [repeat, setRepeat] = useState(initial?.repeat === '∞' ? '' : initial?.repeat || '')
  const [skills, setSkills] = useState((initial?.skills || []).join(', '))
  const [script, setScript] = useState(initial?.script || '')
  const [workdir, setWorkdir] = useState(initial?.workdir || '')
  const [noAgent, setNoAgent] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const isEditing = Boolean(initial)

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!schedule.trim()) return
    setSubmitting(true)
    const parsedSkills = skills.split(',').map((skill) => skill.trim()).filter(Boolean)
    const input: CronJobInput = {
      name: name.trim() || undefined,
      schedule: schedule.trim(),
      deliver: deliver.trim() || 'local',
      repeat: repeat.trim() || undefined,
      skills: parsedSkills,
      script: script.trim() || undefined,
      workdir: workdir.trim() || undefined,
      no_agent: noAgent,
    }
    if (!isEditing || prompt.trim()) input.prompt = prompt.trim()
    const ok = await onSubmit(input)
    setSubmitting(false)
    if (ok) onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-[var(--bg-secondary)] rounded-2xl border border-[var(--border)] p-5 w-[520px] max-h-[90vh] overflow-y-auto shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-medium text-[var(--text-primary)]">{isEditing ? 'Edit Cron Job' : 'New Cron Job'}</h3>
            <p className="text-[11px] text-[var(--text-muted)] mt-0.5">Schedule autonomous Hermes runs from Express.</p>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--bg-hover)] text-[var(--text-muted)]"><X className="w-4 h-4" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <InputField label="Name" value={name} onChange={setName} placeholder="nightly-health-check" autoFocus />

          <div className="grid grid-cols-[1fr,1.2fr] gap-3">
            <SelectField label="Preset" value={schedulePresets.some((preset) => preset.value === schedule) ? schedule : 'custom'}
              onChange={(value) => { if (value !== 'custom') setSchedule(value) }}
              options={[...schedulePresets, { label: 'Custom', value: 'custom' }]} />
            <InputField label="Schedule" value={schedule} onChange={setSchedule} placeholder="0 */2 * * * or every 2h" />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">
              Prompt {isEditing && <span className="font-normal opacity-70">(blank keeps existing)</span>}
            </label>
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)}
              placeholder="Self-contained task instruction for the scheduled run..."
              rows={5}
              className="w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)] resize-none" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <InputField label="Deliver" value={deliver} onChange={setDeliver} placeholder="local, origin, telegram..." />
            <InputField label="Repeat" value={repeat} onChange={setRepeat} placeholder="blank = forever" />
          </div>

          <InputField label="Skills" value={skills} onChange={setSkills} placeholder="comma-separated skill names" />
          <InputField label="Script" value={script} onChange={setScript} placeholder="optional script path" />
          <InputField label="Workdir" value={workdir} onChange={setWorkdir} placeholder="optional absolute project path" />

          <label className="flex items-start gap-2 p-3 rounded-xl bg-[var(--bg-primary)] border border-[var(--border)] cursor-pointer">
            <input type="checkbox" checked={noAgent} onChange={(e) => setNoAgent(e.target.checked)} className="mt-0.5" />
            <span>
              <span className="block text-xs text-[var(--text-primary)] font-medium">No-agent script mode</span>
              <span className="block text-[10px] text-[var(--text-muted)] mt-0.5">Use only when the script emits the final message itself.</span>
            </span>
          </label>

          <div className="flex gap-2 pt-2">
            <button type="submit" disabled={!schedule.trim() || submitting}
              className="flex-1 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:bg-[var(--accent-hover)] disabled:opacity-40 transition-colors">
              {submitting ? 'Saving...' : isEditing ? 'Update Job' : 'Create Job'}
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
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  autoFocus?: boolean
}) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{label}</label>
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} autoFocus={autoFocus}
        className="w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none focus:border-[var(--accent)]" />
    </div>
  )
}

function SelectField({ label, value, onChange, options }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[var(--text-muted)] mb-1">{label}</label>
      <select value={value} onChange={(event) => onChange(event.target.value)}
        className="w-full bg-[var(--bg-primary)] border border-[var(--border)] rounded-lg px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]">
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </div>
  )
}
