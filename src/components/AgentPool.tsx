import { type CSSProperties, useEffect, useState } from 'react'
import { useAgentsStore, AGENT_PROFILES } from '../stores/agentsStore'
import { fetchModelCatalog, fetchProfileConfig, providerForModel, updateProfileModel, type ModelCatalog } from '../lib/bridge'
import { type AgentStatus } from '../types/multiagent'
import { motion } from 'motion/react'
import { Square, Snowflake, RotateCcw, Skull, Plus, Settings, X, Sparkles, Terminal, Palette, PenTool, Cog, ShieldCheck, type LucideIcon } from 'lucide-react'

const STATUS_CONFIG: Record<AgentStatus, { label: string; color: string; pulse: boolean }> = {
  idle: { label: 'Idle', color: 'var(--theme-success)', pulse: false },
  busy: { label: 'Working', color: 'var(--theme-success)', pulse: true },
  frozen: { label: 'Frozen', color: 'var(--theme-accent)', pulse: false },
  stopped: { label: 'Stopped', color: 'var(--theme-warning)', pulse: false },
  error: { label: 'Error', color: 'var(--theme-danger)', pulse: false },
  starting: { label: 'Starting', color: 'var(--theme-warning)', pulse: true },
}

const MODE_LABELS: Record<string, string> = {
  background: 'Background',
  in_turn: 'In-Turn',
  acp: 'External',
}

const PROFILE_ICONS: Record<string, LucideIcon> = {
  orchestrator: Sparkles,
  research: Sparkles,
  code: Terminal,
  creative: Palette,
  copy: PenTool,
  ops: Cog,
  reviewer: ShieldCheck,
}

const EMPTY_CATALOG: ModelCatalog = { providers: [], flat: [] }

export default function AgentPool() {
  const { agents, addAgent, toggleAgentFreeze, resetAgent, stopAgent, killAgent, updateAgentModel, fetchFromBridge, tick } = useAgentsStore()
  const [showAddModal, setShowAddModal] = useState(false)
  const [progressSeed, setProgressSeed] = useState(0)
  const [selectedProfile, setSelectedProfile] = useState<string | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [editingAgentModel, setEditingAgentModel] = useState<string | null>(null)
  const [catalog, setCatalog] = useState<ModelCatalog>(EMPTY_CATALOG)
  const [modelSearch, setModelSearch] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [confirmKill, setConfirmKill] = useState<string | null>(null)

  // Simulated progress for busy agents
  useEffect(() => {
    if (!agents.some(a => a.status === 'busy' && a.current_task_id)) return
    const interval = setInterval(() => {
      setProgressSeed((p) => (p + 2) % 70)
    }, 2000)
    return () => clearInterval(interval)
  }, [agents])

  // Fetch real agents from bridge on mount
  useEffect(() => {
    fetchFromBridge()
    fetchModelCatalog().then(setCatalog).catch(() => setCatalog(EMPTY_CATALOG))
  }, [fetchFromBridge])

  // Poll for real-time status every 5 seconds
  useEffect(() => {
    const poll = setInterval(() => {
      fetchFromBridge()
    }, 5000)
    return () => clearInterval(poll)
  }, [fetchFromBridge])

  useEffect(() => {
    if (!selectedProfile) return
    let cancelled = false
    const fallback = AGENT_PROFILES.find(p => p.id === selectedProfile)?.model || 'hermes-agent'
    fetchProfileConfig(selectedProfile).then((cfg) => {
      if (!cancelled) setSelectedModel(cfg?.model || fallback)
    })
    return () => { cancelled = true }
  }, [selectedProfile])

  // Tick every second for uptime
  useEffect(() => {
    const interval = setInterval(tick, 1000)
    return () => clearInterval(interval)
  }, [tick])

  const byStatus = (status: AgentStatus) => agents.filter(a => a.status === status)
  const busyCount = byStatus('busy').length
  const idleCount = byStatus('idle').length

  const modelIds = catalog.flat.map((model) => model.id)
  const filteredCatalog = catalog.providers
    .map(group => ({
      ...group,
      models: group.models.filter(model => {
        const q = modelSearch.trim().toLowerCase()
        if (!q) return true
        return model.id.toLowerCase().includes(q)
          || model.provider.toLowerCase().includes(q)
          || group.label.toLowerCase().includes(q)
      }),
    }))
    .filter(group => group.models.length > 0)

  const handleAddAgent = async (profileId: string) => {
    setSavingProfile(true)
    try {
      if (selectedModel) await updateProfileModel(profileId, selectedModel, providerForModel(catalog, selectedModel))
      addAgent(profileId, selectedModel || undefined)
      await fetchFromBridge()
    } finally {
      setSavingProfile(false)
      setShowAddModal(false)
      setSelectedProfile(null)
      setSelectedModel('')
      setModelSearch('')
    }
  }
  const handleAgentModelChange = async (agentId: string, profileId: string, model: string) => {
    if (!model) return
    updateAgentModel(agentId, model)
    setEditingAgentModel(null)
    const ok = await updateProfileModel(profileId, model, providerForModel(catalog, model))
    if (!ok) {
      await fetchFromBridge()
    }
  }



  return (
    <div className="h-full overflow-y-auto px-5 py-5">
      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <h1 className="text-base font-semibold text-[var(--theme-text)]">Agent Pool</h1>
          <p className="text-sm text-[var(--theme-muted)] mt-0.5">
            {agents.length} agents · {busyCount} busy · {idleCount} idle
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowAddModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--theme-accent)] text-xs font-medium text-white hover:opacity-90 transition-opacity">
            <Plus className="w-3.5 h-3.5" /> Add Agent
          </button>
        </div>
      </div>

      {/* Profile badges — quick overview of available profiles */}
      <div className="flex flex-wrap gap-2 mb-4">
        {AGENT_PROFILES.map((p) => {
          const Icon = PROFILE_ICONS[p.id] || Sparkles
          const count = agents.filter(a => a.profile === p.id && a.status !== 'stopped').length
          return (
            <div key={p.id}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[var(--theme-panel)] border border-[var(--theme-border)] text-xs text-[var(--theme-muted)]"
              title={p.description}>
              <Icon className="w-3 h-3" style={{ color: p.color }} />
              <span>{p.emoji} {p.name}</span>
              {count > 0 && (
                <span className="ml-0.5 w-4 h-4 rounded-full bg-[var(--theme-accent)]/10 text-[var(--theme-accent)] flex items-center justify-center text-[10px] font-medium">
                  {count}
                </span>
              )}
            </div>
          )
        })}
      </div>

      {/* Agent grid */}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {agents.map((agent, i) => {
          const cfg = STATUS_CONFIG[agent.status]
          const emoji = agent.persona?.emoji || '🤖'
          return (
            <motion.div
              key={agent.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              className="agent-card rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-sidebar)] p-4 hover:border-[var(--theme-accent)]/30 transition-all"
            >
              {/* Header */}
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[var(--theme-panel)] flex items-center justify-center text-lg relative
                    before:absolute before:inset-[-2px] before:rounded-[14px] before:bg-gradient-to-br before:from-[var(--theme-accent)] before:to-transparent before:opacity-40 before:pointer-events-none
                    border border-[var(--theme-border)]"
                    style={agent.color ? ({ '--tw-gradient-from': agent.color } as CSSProperties) : {}}>
                    {emoji}
                  </div>
                  <div>
                    <h3 className="text-sm font-medium text-[var(--theme-text)]">{agent.name}</h3>
                    {agent.role && <p className="text-[10px] text-[var(--theme-muted)]">{agent.role}</p>}
                    {editingAgentModel === agent.id ? (
                      <select
                        value={agent.model}
                        autoFocus
                        onBlur={() => setEditingAgentModel(null)}
                        onChange={(e) => handleAgentModelChange(agent.id, agent.profile, e.target.value)}
                        className="mt-1 max-w-[180px] rounded-md border border-[var(--theme-border)] bg-[var(--theme-panel)] px-2 py-1 text-[10px] text-[var(--theme-text)] font-mono outline-none focus:border-[var(--theme-accent)]"
                      >
                        {agent.model && !modelIds.includes(agent.model) && <option value={agent.model}>{agent.model}</option>}
                        {catalog.flat.length === 0 && <option value={agent.model || 'hermes-agent'}>{agent.model || 'hermes-agent'}</option>}
                        {catalog.providers.map((group) => (
                          <optgroup key={group.id} label={group.label}>
                            {group.models.map((m) => <option key={`${m.provider}:${m.id}`} value={m.id}>{m.id}</option>)}
                          </optgroup>
                        ))}
                      </select>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditingAgentModel(agent.id)}
                        className="mt-0.5 max-w-[180px] truncate rounded-md px-1.5 py-0.5 text-left text-[11px] text-[var(--theme-muted)] font-mono hover:bg-[var(--theme-panel)] hover:text-[var(--theme-text)] transition-colors"
                        title="Click to change model"
                      >
                        {agent.model || 'hermes-agent'} ▼
                      </button>
                    )}
                  </div>
                </div>
                <motion.span
                  animate={cfg.pulse ? { opacity: [1, 0.4, 1] } : {}}
                  transition={cfg.pulse ? { repeat: Infinity, duration: 2 } : {}}
                  className="w-2 h-2 rounded-full shrink-0 mt-1.5"
                  style={{ backgroundColor: cfg.color }}
                />
              </div>

              {/* Description */}
              {agent.description && (
                <p className="text-[11px] text-[var(--theme-muted)] mb-3 leading-relaxed line-clamp-2">{agent.description}</p>
              )}

              {/* Status bar */}
              <div className="flex items-center gap-2 mb-3 text-xs">
                <span className="text-[var(--theme-muted)]">{cfg.label}</span>
                <span className="text-[var(--theme-border)]">·</span>
                <span className="text-[var(--theme-muted)]">{MODE_LABELS[agent.mode]}</span>
                <span className="text-[var(--theme-border)]">·</span>
                <span className="text-[var(--theme-muted)]">{agent.profile}</span>
              </div>

              {/* Metrics row */}
              <div className="grid grid-cols-3 gap-2 mb-3">
                <Metric label="Uptime" value={formatUptime(agent.uptime_seconds)} />
                <Metric label="Tokens" value={abbr(agent.token_usage.total)} />
                <Metric label="Tools" value={String(agent.tools_enabled.length)} />
              </div>

              {/* Skills chips */}
              {agent.skills_loaded.length > 0 && (
                <div className="flex flex-wrap gap-1 mb-3">
                  {agent.skills_loaded.slice(0, 3).map((s) => (
                    <span key={s} className="px-1.5 py-0.5 rounded text-[9px] bg-[var(--theme-panel)] text-[var(--theme-muted)] truncate max-w-[100px]">
                      {s.split('-').slice(0, 2).join(' ')}
                    </span>
                  ))}
                  {agent.skills_loaded.length > 3 && (
                    <span className="text-[9px] text-[var(--theme-muted)]">+{agent.skills_loaded.length - 3}</span>
                  )}
                </div>
              )}

              {/* Progress bar for busy agents */}
              {agent.status === 'busy' && agent.current_task_id && (
                <div className="mb-3">
                  <div className="flex items-center justify-between text-[10px] text-[var(--theme-muted)] mb-1">
                    <span>Task progress</span>
                    <span>{30 + progressSeed}%</span>
                  </div>
                  <div className="h-1.5 bg-[var(--theme-panel)] rounded-full overflow-hidden">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ backgroundColor: agent.color || 'var(--theme-accent)' }}
                      animate={{ width: `${30 + progressSeed}%` }}
                      transition={{ duration: 1.5, ease: 'easeInOut' }}
                    />
                  </div>
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center gap-1 pt-2 border-t border-[var(--theme-border)]">
                {agent.status !== 'stopped' && (
                  <ActionBtn icon={Square} label="Stop" color="var(--theme-warning)" onClick={() => stopAgent(agent.id)} />
                )}
                <ActionBtn icon={Snowflake} label={agent.status === 'frozen' ? 'Unfreeze' : 'Freeze'}
                  color={agent.status === 'frozen' ? 'var(--theme-success)' : 'var(--theme-accent)'}
                  onClick={() => toggleAgentFreeze(agent.id)} />
                <ActionBtn icon={RotateCcw} label="Reset" color="var(--theme-muted)" onClick={() => resetAgent(agent.id)} />
                {confirmKill === agent.id ? (
                  <>
                    <ActionBtn icon={Skull} label="Confirm" color="var(--theme-danger)" onClick={() => killAgent(agent.id)} />
                    <ActionBtn icon={X} label="No" color="var(--theme-muted)" onClick={() => setConfirmKill(null)} />
                  </>
                ) : (
                  <ActionBtn icon={Skull} label="Kill" color="var(--theme-danger)" onClick={() => setConfirmKill(agent.id)} />
                )}
                <ActionBtn icon={Settings} label="Config" color="var(--theme-muted)" onClick={() => setEditingAgentModel(agent.id)} />
              </div>
            </motion.div>
          )
        })}
      </div>

      {/* Empty state */}
      {agents.length === 0 && (
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <div className="text-4xl mb-3">🤖</div>
          <h3 className="text-sm font-medium text-[var(--theme-text)] mb-1">No Agents Running</h3>
          <p className="text-xs text-[var(--theme-muted)] max-w-xs">Add an agent profile to start managing tasks. Desktop Agent is pre-configured for building this app.</p>
          <button onClick={() => setShowAddModal(true)}
            className="mt-4 flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--theme-accent)] text-white text-sm font-medium hover:opacity-90 transition-opacity">
            <Plus className="w-4 h-4" /> Add Your First Agent
          </button>
        </div>
      )}

      {/* Add Agent Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={() => { setShowAddModal(false); setSelectedProfile(null) }}>
          <div className="bg-[var(--theme-sidebar)] rounded-2xl border border-[var(--theme-border)] p-5 w-[480px] max-h-[80vh] overflow-y-auto shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-semibold text-[var(--theme-text)]">Add Agent</h3>
              <button onClick={() => { setShowAddModal(false); setSelectedProfile(null) }} className="p-1 rounded-lg hover:bg-[var(--theme-panel)] text-[var(--theme-muted)]">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--theme-muted)] mb-4">Select a profile to spawn a new agent with pre-configured role, tools, and skills.</p>

            <div className="space-y-2">
              {AGENT_PROFILES.map((p) => {
                const existing = agents.filter(a => a.profile === p.id && a.status !== 'stopped').length
                return (
                  <button key={p.id}
                    onClick={() => setSelectedProfile(p.id)}
                    className={`w-full flex items-start gap-3 p-3 rounded-xl border bg-[var(--theme-panel)] hover:border-[var(--theme-accent)]/40 hover:bg-[var(--theme-sidebar)] transition-all text-left group ${
                      selectedProfile === p.id ? 'border-[var(--theme-accent)] ring-1 ring-[var(--theme-accent)]/30' : 'border-[var(--theme-border)]'
                    }`}
                  >
                    <div className="w-9 h-9 rounded-lg flex items-center justify-center text-base shrink-0"
                      style={{ backgroundColor: p.color + '20' }}>
                      {p.emoji}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-[var(--theme-text)]">{p.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full" style={{ backgroundColor: p.color + '20', color: p.color }}>{p.role}</span>
                        {existing > 0 && <span className="text-[10px] text-[var(--theme-muted)]">({existing} running)</span>}
                      </div>
                      <p className="text-[11px] text-[var(--theme-muted)] mt-0.5 line-clamp-1">{p.description}</p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="text-[10px] flex items-center gap-1 text-[var(--theme-muted)]"><Terminal className="w-2.5 h-2.5" /> {p.defaultTools.join(', ')}</span>
                        {p.defaultSkills.length > 0 && (
                          <span className="text-[10px] flex items-center gap-1 text-[var(--theme-muted)]"><Settings className="w-2.5 h-2.5" /> {p.defaultSkills.length} skills</span>
                        )}
                      </div>
                    </div>
                    <Plus className="w-4 h-4 text-[var(--theme-accent)] opacity-0 group-hover:opacity-100 transition-opacity mt-1 shrink-0" />
                  </button>
                )
              })}
            </div>

            {selectedProfile && (
              <div className="mt-4 pt-4 border-t border-[var(--theme-border)] space-y-3">
                <label className="block text-[10px] uppercase tracking-wider text-[var(--theme-muted)] font-medium">Model for this agent profile</label>
                <input
                  value={modelSearch}
                  onChange={(e) => setModelSearch(e.target.value)}
                  placeholder="Search GPT, Codex, OpenCode Go..."
                  className="w-full rounded-lg border border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2 text-xs text-[var(--theme-text)] placeholder:text-[var(--theme-muted)] outline-none focus:border-[var(--theme-accent)]"
                />
                <select
                  value={selectedModel}
                  onChange={(e) => setSelectedModel(e.target.value)}
                  className="w-full rounded-lg border border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2 text-xs text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
                >
                  {selectedModel && !modelIds.includes(selectedModel) && <option value={selectedModel}>{selectedModel}</option>}
                  {catalog.flat.length === 0 && <option value={selectedModel || 'hermes-agent'}>{selectedModel || 'hermes-agent'}</option>}
                  {filteredCatalog.map((group) => (
                    <optgroup key={group.id} label={group.label}>
                      {group.models.map((m) => <option key={`${m.provider}:${m.id}`} value={m.id}>{m.id}</option>)}
                    </optgroup>
                  ))}
                </select>
                <button
                  disabled={savingProfile}
                  onClick={() => handleAddAgent(selectedProfile)}
                  className="w-full rounded-lg bg-[var(--theme-accent)] px-3 py-2 text-xs font-medium text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  {savingProfile ? 'Saving profile...' : 'Save Model + Add Agent'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[var(--theme-panel)] rounded-xl px-3 py-2 text-center">
      <p className="text-xs font-medium text-[var(--theme-text)]">{value}</p>
      <p className="text-[10px] text-[var(--theme-muted)]">{label}</p>
    </div>
  )
}

function ActionBtn({ icon: Icon, label, color, onClick }: { icon: LucideIcon; label: string; color: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group/action flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[10px] hover:bg-[var(--theme-panel)] transition-colors"
      style={{ color }}
    >
      <Icon className="w-3 h-3" />
      <span className="hidden group-hover/action:inline text-[10px]" style={{ color }}>{label}</span>
    </button>
  )
}

function formatUptime(s: number): string {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m`
  return `${s}s`
}

function abbr(n: number): string {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`
  return String(n)
}
