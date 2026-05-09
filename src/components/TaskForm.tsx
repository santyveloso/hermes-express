import { useState, useRef, useCallback } from 'react'
import { type TaskStatus, type TaskPriority, type Task } from '../types/multiagent'
import { useAgentsStore } from '../stores/agentsStore'
import { X, Bot, Mic, MicOff } from 'lucide-react'
import { AudioCapture, transcribeWithBridge, transcribeWithWhisper } from '../lib/audio'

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
  const [selectedAgents, setSelectedAgents] = useState<string[]>(
    initial?.assignee_profiles || (initial?.assignee_profile ? [initial.assignee_profile] : [])
  )
  const [tagsInput, setTagsInput] = useState((initial?.tags || []).join(', '))

  // Voice recording state
  const [isRecording, setIsRecording] = useState(false)
  const [isTranscribing, setIsTranscribing] = useState(false)
  const [recordingDuration, setRecordingDuration] = useState(0)
  const [recordingError, setRecordingError] = useState<string | null>(null)
  const captureRef = useRef<AudioCapture | null>(null)
  const durationIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const formatDuration = (s: number) => {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  const startVoiceRecording = useCallback(async () => {
    setRecordingError(null)
    setRecordingDuration(0)
    setIsRecording(true)

    captureRef.current = new AudioCapture()
    await captureRef.current.startRecording()

    durationIntervalRef.current = setInterval(() => {
      setRecordingDuration(prev => prev + 1)
    }, 1000)
  }, [])

  const stopVoiceRecording = useCallback(async () => {
    if (durationIntervalRef.current) {
      clearInterval(durationIntervalRef.current)
      durationIntervalRef.current = null
    }
    setIsRecording(false)
    setIsTranscribing(true)

    let transcribed = ''
    if (captureRef.current) {
      try {
        const blob = await captureRef.current.stopRecording()
        captureRef.current = null
        // Try local Whisper via bridge first
        try {
          transcribed = await transcribeWithBridge(blob)
        } catch (bridgeErr) {
          console.warn('Local Whisper failed, trying OpenAI Whisper:', bridgeErr)
          const whisperKey = (import.meta as any).env?.VITE_OPENAI_API_KEY
          if (whisperKey) {
            try {
              transcribed = await transcribeWithWhisper(blob, whisperKey)
            } catch (whisperErr) {
              console.warn('OpenAI Whisper also failed:', whisperErr)
              setRecordingError('Failed to transcribe audio. Try again or check your mic.')
            }
          } else {
            setRecordingError('Failed to transcribe audio. Set VITE_OPENAI_API_KEY for OpenAI Whisper fallback.')
          }
        }
      } catch (e) {
        console.warn('Recording failed:', e)
        setRecordingError('Failed to transcribe audio. Try again.')
      }
    }

    if (transcribed) {
      setDescription(prev => {
        const separator = prev.trim() ? ' ' : ''
        return prev + separator + transcribed.trim()
      })
    }
    setIsTranscribing(false)
  }, [])

  const handleMicClick = () => {
    if (isTranscribing) return
    if (isRecording) {
      stopVoiceRecording()
    } else {
      startVoiceRecording()
    }
  }

  const availableAgents = agents.filter(a => a.status !== 'stopped')

  const toggleAgent = (profile: string) => {
    setSelectedAgents(prev =>
      prev.includes(profile)
        ? prev.filter(p => p !== profile)
        : [...prev, profile]
    )
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const tags = tagsInput.split(',').map(t => t.trim()).filter(Boolean)
    const firstAgent = selectedAgents[0] || undefined
    onSubmit({
      title: title.trim(),
      description,
      status,
      priority,
      assignee_profile: firstAgent, // keep for backward compat
      assignee_profiles: selectedAgents.length > 0 ? selectedAgents : undefined,
      tags,
    })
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
            <div className="flex items-center justify-between mb-1">
              <label className="text-[11px] font-medium text-[var(--text-muted)]">Description</label>
              <button
                type="button"
                onClick={handleMicClick}
                disabled={isTranscribing}
                className={`p-1 rounded-md transition-all ${
                  isRecording
                    ? 'text-red-400 bg-red-400/10 recording-pulse'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                }`}
                title={isRecording ? 'Stop recording' : 'Record voice description'}
              >
                {isTranscribing ? (
                  <span className="inline-block w-4 h-4 border-2 border-[var(--text-muted)] border-t-transparent rounded-full animate-spin" />
                ) : isRecording ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            </div>
            {isRecording && (
              <div className="flex items-center gap-2 mb-1.5 px-2 py-1 rounded-md bg-red-400/5 border border-red-400/20">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                <span className="text-[11px] text-red-400 font-medium">Recording…</span>
                <span className="text-[10px] text-[var(--text-muted)] ml-auto">{formatDuration(recordingDuration)}</span>
              </div>
            )}
            {recordingError && (
              <div className="text-[10px] text-red-400 mb-1">{recordingError}</div>
            )}
            <textarea value={description} onChange={(e) => setDescription(e.target.value)}
              placeholder={isRecording ? 'Listening… speak now' : 'Details, context, acceptance criteria…'}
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

          {/* Multi-Agent Assignee — Tag chips */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-[11px] font-medium text-[var(--text-muted)] flex items-center gap-1">
                <Bot className="w-3 h-3" /> Assignee Agents
              </label>
              <span className="text-[10px] text-[var(--text-muted)]">
                {selectedAgents.length}/{availableAgents.length} selected
              </span>
            </div>
            {availableAgents.length === 0 ? (
              <p className="text-[11px] text-[var(--text-muted)] text-center py-2 border border-dashed border-[var(--border)] rounded-lg">No agents available</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {availableAgents.map((a) => {
                  const isSelected = selectedAgents.includes(a.profile)
                  return (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => toggleAgent(a.profile)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)] shadow-sm'
                          : 'bg-[var(--bg-primary)] text-[var(--text-secondary)] border-[var(--border)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="text-xs leading-none">{a.persona?.emoji || '🤖'}</span>
                      <span>{a.name}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>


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
