import { useState, useRef, useEffect } from 'react'
import { useSwarmStore } from '../stores/swarmStore'
import { useAgentsStore } from '../stores/agentsStore'
import { type SwarmPattern } from '../types/multiagent'
import { startSwarm, getSwarmStatus, interveneSwarm, type SwarmSession as BridgeSession } from '../lib/bridge'
import { motion, AnimatePresence } from 'motion/react'
import { Send, Square, Loader2, MessageCircle, ChevronRight, Zap, CheckCircle } from 'lucide-react'

const PATTERNS: { id: SwarmPattern; label: string; desc: string }[] = [
  { id: 'debate', label: 'Debate', desc: 'Agents argue different perspectives until consensus' },
  { id: 'critic', label: 'Critic', desc: 'One proposes, others critique, iterative refinement' },
  { id: 'roleplay', label: 'Role-play', desc: 'Each agent plays a role (dev, QA, PM)' },
  { id: 'voting', label: 'Voting', desc: 'Agents solve independently, then vote' },
  { id: 'refinement', label: 'Refinement', desc: 'A → B improves → C refines (chain)' },
]

export default function SwarmView() {
  const { activeSession, history, completeSwarm, stopSwarm, clearActive } = useSwarmStore()
  const { agents: availableAgents } = useAgentsStore()
  const [showSetup, setShowSetup] = useState(!activeSession)
  const [question, setQuestion] = useState('')
  const [selectedAgents, setSelectedAgents] = useState<string[]>([availableAgents[0]?.id || ''].filter(Boolean))
  const [pattern, setPattern] = useState<SwarmPattern>('debate')
  const [maxRounds, setMaxRounds] = useState(3)
  const [swarmId, setSwarmId] = useState<string | null>(null)
  const [bridgeSession, setBridgeSession] = useState<BridgeSession | null>(null)
  const [loading, setLoading] = useState(false)
  const [interventionText, setInterventionText] = useState('')
  const messagesEndRef = useRef<HTMLDivElement>(null)

  // Poll bridge for swarm status
  useEffect(() => {
    if (!swarmId) return
    const poll = async () => {
      const session = await getSwarmStatus(swarmId)
      if (session) {
        setBridgeSession(session)
        if (session.status === 'completed' || session.status === 'error') {
          completeSwarm(session.consensus || 'No consensus', session.confidence || 0)
          setSwarmId(null)
        }
      }
    }
    poll()
    const interval = setInterval(poll, 2000)
    return () => clearInterval(interval)
  }, [swarmId])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [bridgeSession?.messages])

  const handleStart = async () => {
    if (!question.trim() || selectedAgents.length < 2) return
    setLoading(true)

    const agents = selectedAgents.map(id => {
      const a = availableAgents.find(x => x.id === id)
      return { profile: a?.profile || id, role: a?.name || id, model: a?.model || '' }
    })

    const result = await startSwarm({ question, agents, pattern, max_rounds: maxRounds })
    if (result?.swarm_id) {
      setSwarmId(result.swarm_id)
      setShowSetup(false)
    }
    setLoading(false)
  }

  const handleIntervene = async () => {
    if (!interventionText.trim() || !bridgeSession) return
    const ok = await interveneSwarm(swarmId!, interventionText.trim())
    if (ok) {
      useSwarmStore.getState().intervene(interventionText.trim())
    }
    setInterventionText('')
  }

  // Derive messages from bridge or local store
  const displayMessages = bridgeSession?.messages || activeSession?.messages || []

  // Setup mode
  if (showSetup || (!activeSession && !swarmId)) {
    return (
      <div className="h-full overflow-y-auto px-6 py-6">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl mx-auto space-y-6">
          <div>
            <h1 className="text-base font-semibold text-[var(--theme-text)]">Swarm Debate</h1>
            <p className="text-sm text-[var(--theme-muted)] mt-0.5">Multiple agents debate a question using real models</p>
          </div>

          {history.length > 0 && (
            <div className="rounded-xl border border-[var(--theme-border)] bg-[var(--theme-sidebar)] p-3">
              <p className="text-[10px] font-medium text-[var(--theme-muted)] uppercase tracking-wider mb-2">Past Sessions</p>
              <div className="space-y-1">
                {history.slice(-3).reverse().map((s) => (
                  <button key={s.id}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs text-[var(--theme-muted)] hover:bg-[var(--theme-panel)] hover:text-[var(--theme-text)] transition-colors text-left">
                    <ChevronRight className="w-3 h-3 shrink-0" />
                    <span className="truncate flex-1">{s.question.slice(0, 60)}...</span>
                    <span className="text-[10px] shrink-0">{s.consensus ? '✓' : s.status}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-4 rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-sidebar)] p-5">
            <div>
              <label className="block text-xs font-medium text-[var(--theme-text)] mb-1.5">Question / Goal</label>
              <textarea value={question} onChange={(e) => setQuestion(e.target.value)}
                placeholder="What should the agents debate?"
                rows={3}
                className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-xl px-4 py-3 text-sm text-[var(--theme-text)] placeholder-[var(--theme-muted)] outline-none focus:border-[var(--theme-accent)] resize-none" />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--theme-text)] mb-1.5">Agents (select 2-5)</label>
              <div className="flex flex-wrap gap-2">
                {availableAgents.map((a) => {
                  const selected = selectedAgents.includes(a.id)
                  return (
                    <button key={a.id}
                      onClick={() => setSelectedAgents(prev =>
                        selected ? prev.filter(id => id !== a.id)
                          : prev.length < 5 ? [...prev, a.id] : prev
                      )}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all ${
                        selected ? 'bg-[var(--theme-accent)] text-white' : 'bg-[var(--theme-panel)] text-[var(--theme-muted)] hover:bg-[var(--theme-card)]'
                      }`}>
                      {a.persona?.emoji || '🤖'} {a.name} <span className="opacity-60">({a.model})</span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--theme-text)] mb-1.5">Pattern</label>
                <select value={pattern} onChange={(e) => setPattern(e.target.value as SwarmPattern)}
                  className="w-full bg-[var(--theme-input)] border border-[var(--theme-border)] rounded-xl px-3 py-2.5 text-sm text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]">
                  {PATTERNS.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
                <p className="text-[10px] text-[var(--theme-muted)] mt-1">{PATTERNS.find(p => p.id === pattern)?.desc}</p>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--theme-text)] mb-1.5">Max Rounds</label>
                <input type="range" min={1} max={5} value={maxRounds} onChange={(e) => setMaxRounds(Number(e.target.value))}
                  className="w-full accent-[var(--theme-accent)]" />
                <span className="text-sm font-mono text-[var(--theme-text)]">{maxRounds}</span>
              </div>
            </div>

            <button onClick={handleStart} disabled={!question.trim() || selectedAgents.length < 2 || loading}
              className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-[var(--theme-accent)] text-white text-sm font-medium hover:opacity-90 disabled:opacity-40 transition-opacity">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              {loading ? 'Starting...' : `Start Swarm (${selectedAgents.length} agents, ${pattern}, ${maxRounds} rounds)`}
            </button>
          </div>
        </motion.div>
      </div>
    )
  }

  const session = bridgeSession
  const isRunning = session?.status === 'starting' || session?.status === 'running'
  const isDone = session?.status === 'completed' || session?.status === 'error'

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--theme-border)] shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2">
            {(session?.agents || []).map((a, i) => (
              <span key={i} className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold"
                style={{ backgroundColor: `var(--theme-accent)`, color: 'white' }}>{a.role[0]}</span>
            ))}
          </div>
          <span className="text-sm font-medium text-[var(--theme-text)] truncate">{session?.question}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[11px] text-[var(--theme-muted)]">Round {session?.current_round || 0}/{session?.max_rounds}</span>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
            isRunning ? 'bg-[var(--theme-success)]/20 text-[var(--theme-success)]' :
            isDone ? 'bg-[var(--theme-accent)]/20 text-[var(--theme-accent)]' :
            'bg-[var(--theme-muted)]/20 text-[var(--theme-muted)]'
          }`}>{session?.status}</span>
          {isRunning && (
            <button onClick={stopSwarm} className="p-1.5 rounded-lg hover:bg-[var(--theme-panel)] text-[var(--theme-danger)]">
              <Square className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <AnimatePresence>
          {displayMessages.map((msg, i) => (
            <motion.div key={i} initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}
              className="mb-3 flex justify-start">
              <div className="max-w-[75%]">
                <div className="flex items-center gap-1.5 mb-1 px-1">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--theme-accent)' }} />
                  <span className="text-[11px] font-medium text-[var(--theme-text)]">{msg.agent} ({msg.role})</span>
                  <span className="text-[10px] text-[var(--theme-muted)]">R{msg.round}</span>
                </div>
                <div className="bg-[var(--theme-panel)] border border-[var(--theme-border)] rounded-2xl rounded-bl-sm px-4 py-2.5">
                  <p className="text-sm text-[var(--theme-text)] leading-relaxed whitespace-pre-wrap">{msg.message}</p>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {isRunning && (
          <div className="flex justify-start mb-3">
            <div className="bg-[var(--theme-panel)] rounded-2xl rounded-bl-sm px-4 py-3">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-[var(--theme-accent)]" />
                <span className="text-xs text-[var(--theme-muted)]">Agents debating with real models...</span>
              </div>
            </div>
          </div>
        )}

        {session?.consensus && (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
            className="rounded-2xl border border-[var(--theme-accent)]/30 bg-[var(--theme-accent)]/5 p-4 mb-3">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle className="w-4 h-4 text-[var(--theme-accent)]" />
              <span className="text-sm font-semibold text-[var(--theme-text)]">Consensus</span>
            </div>
            <p className="text-sm text-[var(--theme-text)] leading-relaxed">{session.consensus}</p>
          </motion.div>
        )}

        {session?.error && (
          <div className="rounded-2xl border border-[var(--theme-danger)]/30 bg-[var(--theme-danger)]/5 p-4 mb-3">
            <p className="text-sm text-[var(--theme-danger)]">{session.error}</p>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {isRunning && (
        <div className="border-t border-[var(--theme-border)] px-4 py-3">
          <div className="flex items-end gap-2 bg-[var(--theme-input)] rounded-xl border border-[var(--theme-border)] px-3 py-2 focus-within:border-[var(--theme-accent)] transition-colors">
            <MessageCircle className="w-4 h-4 text-[var(--theme-muted)] mb-1" />
            <textarea value={interventionText} onChange={(e) => setInterventionText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleIntervene() } }}
              placeholder="Intervene in the debate..."
              rows={1}
              className="flex-1 bg-transparent border-none outline-none text-sm text-[var(--theme-text)] placeholder-[var(--theme-muted)] resize-none py-1" />
            <button onClick={handleIntervene} disabled={!interventionText.trim()}
              className="p-1.5 rounded-lg bg-[var(--theme-accent)] text-white disabled:opacity-40 hover:opacity-90 transition-opacity">
              <Send className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {isDone && (
        <div className="border-t border-[var(--theme-border)] px-4 py-3 flex gap-2">
          <button onClick={clearActive}
            className="flex-1 px-4 py-2 rounded-xl bg-[var(--theme-accent)] text-white text-sm font-medium hover:opacity-90 transition-opacity">
            New Swarm
          </button>
        </div>
      )}
    </div>
  )
}
