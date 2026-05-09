import { useState } from 'react'
import { motion, AnimatePresence } from 'motion/react'
import { AlertTriangle, Bomb, Snowflake, RotateCcw, Skull, Square, ShieldOff, X } from 'lucide-react'
import { useAgentsStore } from '../stores/agentsStore'
import { type AgentInstance } from '../types/multiagent'

type EmergencyAction = 'cancel' | 'kill' | 'freeze' | 'unfreeze' | 'reset' | 'emergency_stop'

interface ConfirmState {
  action: EmergencyAction
  label: string
  description: string
  agentId?: string
}

const ACTION_CONFIG: Record<EmergencyAction, { icon: any; label: string; description: string; color: string; danger: boolean }> = {
  cancel: { icon: Square, label: 'Cancel AI', description: 'Gracefully stop the current run.', color: 'var(--theme-warning)', danger: false },
  kill: { icon: Skull, label: 'Kill', description: 'Force-kill the process (SIGKILL). Unsaved work lost.', color: 'var(--theme-danger)', danger: true },
  freeze: { icon: Snowflake, label: 'Freeze', description: 'Pause without losing state (SIGSTOP).', color: 'var(--theme-accent)', danger: false },
  unfreeze: { icon: ShieldOff, label: 'Unfreeze', description: 'Resume frozen agent (SIGCONT).', color: 'var(--theme-success)', danger: false },
  reset: { icon: RotateCcw, label: 'Reset', description: 'Kill + restart with clean state.', color: 'var(--theme-warning)', danger: true },
  emergency_stop: { icon: Bomb, label: 'Emergency Stop', description: 'STOP EVERYTHING — all agents, all tasks.', color: 'var(--theme-danger)', danger: true },
}

export default function EmergencyPanel({ onClose }: { onClose: () => void }) {
  const { agents, stopAgent, toggleAgentFreeze, resetAgent, killAgent } = useAgentsStore()
  const [confirm, setConfirm] = useState<ConfirmState | null>(null)
  const [log, setLog] = useState<string[]>([])
  const [actioning, setActioning] = useState(false)

  const addLog = (msg: string) => setLog((prev) => [msg, ...prev].slice(0, 20))

  const executeAction = async (action: EmergencyAction, agentId?: string) => {
    const cfg = ACTION_CONFIG[action]
    setActioning(true)
    addLog(`🔴 ${cfg.label}${agentId ? ` on ${agentId}` : ' — ALL AGENTS'}`)

    try {
      switch (action) {
        case 'cancel': {
          if (agentId) {
            await stopAgent(agentId)
            addLog(`  ✓ ${agentId} stopped via SIGTERM`)
          }
          break
        }
        case 'kill': {
          if (agentId) {
            await killAgent(agentId)
            addLog(`  ✓ ${agentId} killed via SIGKILL`)
          }
          break
        }
        case 'freeze': {
          if (agentId) {
            await toggleAgentFreeze(agentId)
            addLog(`  ✓ ${agentId} frozen (SIGSTOP)`)
          }
          break
        }
        case 'unfreeze': {
          if (agentId) {
            await toggleAgentFreeze(agentId)
            addLog(`  ✓ ${agentId} resumed (SIGCONT)`)
          }
          break
        }
        case 'reset': {
          if (agentId) {
            await resetAgent(agentId)
            addLog(`  ✓ ${agentId} reset (SIGKILL + restart)`)
          }
          break
        }
        case 'emergency_stop': {
          for (const a of agents) {
            await stopAgent(a.id)
          }
          addLog(`  ✓ ALL AGENTS STOPPED (${agents.length} total)`)
          break
        }
      }
    } catch (e) {
      addLog(`  ✗ Error: ${String(e)}`)
    } finally {
      setActioning(false)
      setConfirm(null)
    }
  }

  const handleConfirm = () => {
    if (!confirm) return
    executeAction(confirm.action, confirm.agentId)
  }

  const busyCount = agents.filter(a => a.status === 'busy').length
  const frozenCount = agents.filter(a => a.status === 'frozen').length
  const errorCount = agents.filter(a => a.status === 'error').length

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 backdrop-blur-sm" onClick={onClose}>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-[var(--theme-sidebar)] rounded-2xl border border-[var(--theme-border)] w-[480px] max-h-[80vh] flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--theme-border)]">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--theme-danger)]/20 flex items-center justify-center">
              <AlertTriangle className="w-4 h-4 text-[var(--theme-danger)]" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[var(--theme-text)]">Emergency Controls</h2>
              <p className="text-xs text-[var(--theme-muted)]">{busyCount} busy · {frozenCount} frozen · {errorCount} errors</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--theme-panel)] text-[var(--theme-muted)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Per-agent controls */}
          <div className="space-y-2">
            <p className="text-[11px] font-medium text-[var(--theme-muted)] uppercase tracking-wider px-1">Agents</p>
            {agents.map((agent) => (
              <AgentControl
                key={agent.id}
                agent={agent}
                disabled={actioning}
                onAction={(action) => {
                  if (ACTION_CONFIG[action].danger) {
                    setConfirm({ action, agentId: agent.id, label: ACTION_CONFIG[action].label, description: ACTION_CONFIG[action].description })
                  } else {
                    executeAction(action, agent.id)
                  }
                }}
              />
            ))}
          </div>

          {/* Global emergency stop */}
          <div className="pt-2 border-t border-[var(--theme-border)]">
            <button
              onClick={() => setConfirm({
                action: 'emergency_stop',
                label: 'EMERGENCY STOP',
                description: 'This will stop ALL running agents immediately. Active tasks will be interrupted.',
              })}
              disabled={actioning}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[var(--theme-danger)]/10 border border-[var(--theme-danger)]/30 text-[var(--theme-danger)] text-sm font-medium hover:bg-[var(--theme-danger)]/20 disabled:opacity-50 transition-colors"
            >
              <Bomb className="w-4 h-4" />
              EMERGENCY STOP — All Agents
            </button>
          </div>

          {/* Confirmation dialog */}
          <AnimatePresence>
            {confirm && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="rounded-xl border border-[var(--theme-danger)]/40 bg-[var(--theme-danger)]/5 p-4 overflow-hidden"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-[var(--theme-danger)] shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <p className="text-sm font-semibold text-[var(--theme-text)]">{confirm.label}</p>
                    <p className="text-xs text-[var(--theme-muted)] mt-1">{confirm.description}</p>
                    <div className="flex gap-2 mt-3">
                      <button
                        onClick={handleConfirm}
                        disabled={actioning}
                        className="px-4 py-1.5 rounded-lg bg-[var(--theme-danger)] text-white text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity"
                      >
                        {actioning ? 'Executing...' : `Confirm ${confirm.label}`}
                      </button>
                      <button
                        onClick={() => setConfirm(null)}
                        disabled={actioning}
                        className="px-4 py-1.5 rounded-lg bg-[var(--theme-panel)] text-[var(--theme-text)] text-xs hover:bg-[var(--theme-card)] transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Action log */}
          {log.length > 0 && (
            <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-panel)] p-3">
              <p className="text-[10px] font-medium text-[var(--theme-muted)] uppercase tracking-wider mb-2">Action Log</p>
              <div className="space-y-1">
                {log.map((entry, i) => (
                  <p key={i} className="text-[11px] font-mono text-[var(--theme-text)] leading-relaxed">{entry}</p>
                ))}
              </div>
            </div>
          )}
        </div>
      </motion.div>
    </div>
  )
}

function AgentControl({ agent, disabled, onAction }: { agent: AgentInstance; disabled: boolean; onAction: (action: EmergencyAction) => void }) {
  const statusColor: Record<string, string> = {
    idle: 'var(--theme-muted)', busy: 'var(--theme-success)', frozen: 'var(--theme-accent)',
    stopped: 'var(--theme-warning)', error: 'var(--theme-danger)', starting: 'var(--theme-warning)',
  }
  const emoji = agent.persona?.emoji || '🤖'

  return (
    <div className="flex items-center gap-3 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2.5">
      <span className="text-base">{emoji}</span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-[var(--theme-text)]">{agent.name}</p>
        <div className="flex items-center gap-2 text-[10px] text-[var(--theme-muted)]">
          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: statusColor[agent.status] || 'gray' }} />
          {agent.status} · {agent.model}
        </div>
      </div>
      <div className="flex items-center gap-1">
        <MiniBtn icon={Square} label="Cancel" color="var(--theme-warning)" onClick={() => onAction('cancel')} disabled={disabled} />
        <MiniBtn icon={Snowflake} label={agent.status === 'frozen' ? 'Unfreeze' : 'Freeze'}
          color={agent.status === 'frozen' ? 'var(--theme-success)' : 'var(--theme-accent)'}
          onClick={() => onAction(agent.status === 'frozen' ? 'unfreeze' : 'freeze')} disabled={disabled} />
        <MiniBtn icon={RotateCcw} label="Reset" color="var(--theme-warning)" onClick={() => onAction('reset')} disabled={disabled} />
        <MiniBtn icon={Skull} label="Kill" color="var(--theme-danger)" onClick={() => onAction('kill')} disabled={disabled} />
      </div>
    </div>
  )
}

function MiniBtn({ icon: Icon, label, color, onClick, disabled }: { icon: any; label: string; color: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="p-1.5 rounded-lg hover:bg-[var(--theme-card)] transition-colors disabled:opacity-30"
      style={{ color }}
      title={label}
    >
      <Icon className="w-3.5 h-3.5" />
    </button>
  )
}
