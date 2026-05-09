import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { type AgentInstance, type AgentStatus } from '../types/multiagent'
import { fetchAgents, type BridgeAgent } from '../lib/bridge'

// Predefined agent profiles matching the multi-agent architecture
export interface AgentProfile {
  id: string
  name: string
  emoji: string
  role: string
  description: string
  model: string
  defaultTools: string[]
  defaultSkills: string[]
  color: string
}

export const AGENT_PROFILES: AgentProfile[] = [
  {
    id: 'orchestrator',
    name: 'Orchestrator',
    emoji: '🧠',
    role: 'Planning & Delegation',
    description: 'Coordinates multi-agent work, breaks down projects, routes tasks, and tracks outcomes.',
    model: 'deepseek-v4-flash',
    defaultTools: ['terminal', 'file', 'search', 'cronjob'],
    defaultSkills: ['kanban-orchestrator', 'subagent-driven-development', 'writing-plans'],
    color: '#6366f1',
  },
  {
    id: 'research',
    name: 'Researcher',
    emoji: '🔬',
    role: 'Research & Analysis',
    description: 'Researches markets, competitors, opportunities, and technical topics. Gathers and synthesizes information.',
    model: 'deepseek-v4-flash',
    defaultTools: ['web', 'search', 'file'],
    defaultSkills: ['web-search', 'arxiv', 'blogwatcher'],
    color: '#22c55e',
  },
  {
    id: 'code',
    name: 'Coder',
    emoji: '⚡',
    role: 'Software Developer',
    description: 'Writes scripts, automations, integrations, and fixes bugs. Full-stack capable.',
    model: 'deepseek-v4-flash',
    defaultTools: ['terminal', 'file', 'search', 'web'],
    defaultSkills: ['systematic-debugging', 'test-driven-development', 'codebase-inspection'],
    color: '#3b82f6',
  },
  {
    id: 'creative',
    name: 'Creative',
    emoji: '🎨',
    role: 'Design & Visual',
    description: 'Creates designs, visual ideas, assets, diagrams, and UI concepts.',
    model: 'deepseek-v4-flash',
    defaultTools: ['file', 'web'],
    defaultSkills: ['architecture-diagram', 'ascii-art', 'excalidraw'],
    color: '#ec4899',
  },
  {
    id: 'copy',
    name: 'Copywriter',
    emoji: '✍️',
    role: 'Content & Copy',
    description: 'Writes copy, ads, emails, landing pages, and content in any tone or language.',
    model: 'deepseek-v4-flash',
    defaultTools: ['file', 'web'],
    defaultSkills: [],
    color: '#f59e0b',
  },
  {
    id: 'ops',
    name: 'Operator',
    emoji: '⚙️',
    role: 'Operations & Maintenance',
    description: 'Manages files, cron jobs, checklists, organization, and system maintenance.',
    model: 'deepseek-v4-flash',
    defaultTools: ['terminal', 'file', 'cronjob'],
    defaultSkills: ['kanban-orchestrator', 'kanban-worker', 'gateway-session-persistence'],
    color: '#8b5cf6',
  },
  {
    id: 'reviewer',
    name: 'Reviewer',
    emoji: '✅',
    role: 'Quality & Review',
    description: 'Reviews outputs for quality, correctness, and consistency before production.',
    model: 'deepseek-v4-flash',
    defaultTools: ['file', 'search'],
    defaultSkills: ['requesting-code-review', 'github-code-review'],
    color: '#14b8a6',
  },
]

function createInstance(profile: AgentProfile, modelOverride?: string): AgentInstance {
  return {
    id: `${profile.id}_${Date.now()}`,
    profile: profile.id,
    name: profile.name,
    persona: { name: profile.name, emoji: profile.emoji },
    model: modelOverride || profile.model,
    status: 'idle' as AgentStatus,
    mode: 'background' as const,
    started_at: new Date().toISOString(),
    uptime_seconds: 0,
    token_usage: { prompt: 0, completion: 0, total: 0 },
    tools_enabled: [...profile.defaultTools],
    skills_loaded: [...profile.defaultSkills],
    last_heartbeat: new Date().toISOString(),
    role: profile.role,
    description: profile.description,
    color: profile.color,
  }
}

interface AgentsStore {
  agents: AgentInstance[]
  loading: boolean
  error: string | null
  fetchFromBridge: () => Promise<void>
  addAgent: (profileId: string, modelOverride?: string) => string
  removeAgent: (id: string) => void
  updateAgentStatus: (id: string, status: AgentStatus) => void
  updateAgentTask: (id: string, taskId: string | undefined) => void
  updateAgentModel: (id: string, model: string) => void
  toggleAgentFreeze: (id: string) => void
  resetAgent: (id: string) => void
  killAgent: (id: string) => void
  stopAgent: (id: string) => void
  tick: () => void
  getAgentsByProfile: (profileId: string) => AgentInstance[]
}

export const useAgentsStore = create<AgentsStore>()(
  persist(
    (set, get) => ({
      agents: [],
      loading: false,
      error: null,

      fetchFromBridge: async () => {
        set({ loading: true, error: null })
        try {
          const bridgeAgents = await fetchAgents()
          if (bridgeAgents.length > 0) {
            const instances: AgentInstance[] = bridgeAgents.map((a: BridgeAgent) => {
              const profile = AGENT_PROFILES.find(p => p.id === a.profile)
              return {
                id: a.id || a.profile,
                profile: a.profile,
                name: a.name || profile?.name || a.profile,
                persona: profile ? { name: profile.name, emoji: profile.emoji } : { name: a.profile, emoji: '🤖' },
                model: a.model || profile?.model || 'unknown',
                status: 'idle' as AgentStatus,
                mode: 'background' as const,
                started_at: new Date().toISOString(),
                uptime_seconds: 0,
                token_usage: { prompt: 0, completion: 0, total: 0 },
                tools_enabled: a.tools_enabled || profile?.defaultTools || [],
                skills_loaded: profile?.defaultSkills || [],
                last_heartbeat: new Date().toISOString(),
                role: profile?.role || '',
                description: profile?.description || '',
                color: profile?.color || 'var(--theme-accent)',
              }
            })
            set({ agents: instances, loading: false })
          } else {
            set({ loading: false })
          }
        } catch (e: unknown) {
          set({ error: e instanceof Error ? e.message : String(e), loading: false })
        }
      },

      addAgent: (profileId, modelOverride) => {
        const profile = AGENT_PROFILES.find(p => p.id === profileId)
        if (!profile) return ''
        const instance = createInstance(profile, modelOverride)
        // Start as 'starting' then transition to 'idle' after a brief moment
        set((s) => ({
          agents: [...s.agents, { ...instance, status: 'starting' as AgentStatus }],
        }))
        // Simulate startup delay
        setTimeout(() => {
          set((s) => ({
            agents: s.agents.map(a =>
              a.id === instance.id ? { ...a, status: 'idle' as AgentStatus } : a
            ),
          }))
        }, 1200)
        return instance.id
      },

      removeAgent: (id) => set((s) => ({ agents: s.agents.filter(a => a.id !== id) })),
      
      updateAgentStatus: (id, status) => set((s) => ({
        agents: s.agents.map(a => a.id === id ? { ...a, status, last_heartbeat: new Date().toISOString() } : a)
      })),
      
      updateAgentTask: (id, taskId) => set((s) => ({
        agents: s.agents.map(a => a.id === id ? { ...a, current_task_id: taskId } : a)
      })),

      updateAgentModel: (id, model) => set((s) => ({
        agents: s.agents.map(a => a.id === id ? { ...a, model, last_heartbeat: new Date().toISOString() } : a)
      })),

      stopAgent: (id) => set((s) => ({
        agents: s.agents.map(a => a.id === id ? { ...a, status: 'stopped' as AgentStatus, current_task_id: undefined, last_heartbeat: new Date().toISOString() } : a)
      })),

      toggleAgentFreeze: (id) => set((s) => ({
        agents: s.agents.map(a => a.id === id ? { ...a, status: (a.status === 'frozen' ? 'idle' : 'frozen') as AgentStatus, last_heartbeat: new Date().toISOString() } : a)
      })),

      resetAgent: (id) => set((s) => ({
        agents: s.agents.map(a => a.id === id ? { ...a, status: 'starting' as AgentStatus, current_task_id: undefined, uptime_seconds: 0, token_usage: { prompt: 0, completion: 0, total: 0 }, last_heartbeat: new Date().toISOString() } : a)
      })),

      killAgent: (id) => set((s) => ({
        agents: s.agents.filter(a => a.id !== id)
      })),

      tick: () => set((s) => ({
        agents: s.agents.map(a => ({
          ...a,
          uptime_seconds: a.uptime_seconds + 1,
        }))
      })),

      getAgentsByProfile: (profileId) => {
        return get().agents.filter(a => a.profile === profileId)
      },
    }),
    { name: 'hermes-agents' }
  )
)
