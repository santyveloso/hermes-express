import { create } from 'zustand'
import { type SwarmSession, type SwarmPattern, type SwarmAgent, type SwarmMessage } from '../types/multiagent'

const AGENT_COLORS = ['#2196F3', '#4CAF50', '#FF5722', '#9C27B0', '#009688']

interface SwarmStore {
  activeSession: SwarmSession | null
  history: SwarmSession[]
  startSwarm: (question: string, agents: { profile: string; role: string }[], pattern: SwarmPattern, maxRounds: number) => string
  addAgentMessage: (agentIndex: number, message: string) => void
  advanceRound: () => void
  completeSwarm: (consensus: string, confidence: number) => void
  stopSwarm: () => void
  intervene: (message: string) => void
  clearActive: () => void
}

export const useSwarmStore = create<SwarmStore>((set) => ({
  activeSession: null,
  history: [],

  startSwarm: (question, agentsConfig, pattern, maxRounds) => {
    const id = `swarm_${Date.now()}`
    const agents: SwarmAgent[] = agentsConfig.map((a, i) => ({
      ...a,
      color: AGENT_COLORS[i % AGENT_COLORS.length],
    }))
    const session: SwarmSession = {
      id, question, pattern, max_rounds: maxRounds, current_round: 0,
      status: 'starting', agents, messages: [],
      created_at: new Date().toISOString(),
    }
    set({ activeSession: session })
    return id
  },

  addAgentMessage: (agentIndex, message) => set((s) => {
    if (!s.activeSession) return s
    const agent = s.activeSession.agents[agentIndex]
    if (!agent) return s
    const msg: SwarmMessage = {
      agent: agent.profile,
      role: agent.role,
      message,
      round: s.activeSession.current_round,
      timestamp: new Date().toISOString(),
    }
    return {
      activeSession: {
        ...s.activeSession,
        messages: [...s.activeSession.messages, msg],
        status: 'running',
      }
    }
  }),

  advanceRound: () => set((s) => {
    if (!s.activeSession) return s
    const nextRound = s.activeSession.current_round + 1
    if (nextRound >= s.activeSession.max_rounds) {
      return {
        activeSession: { ...s.activeSession, current_round: nextRound, status: 'awaiting_human' }
      }
    }
    return {
      activeSession: { ...s.activeSession, current_round: nextRound }
    }
  }),

  completeSwarm: (consensus, confidence) => set((s) => {
    if (!s.activeSession) return s
    const completed = { ...s.activeSession, status: 'completed' as const, consensus, confidence }
    return {
      activeSession: completed,
      history: [...s.history, completed],
    }
  }),

  stopSwarm: () => set((s) => {
    if (!s.activeSession) return s
    return { activeSession: { ...s.activeSession, status: 'stopped' as const } }
  }),

  intervene: (message) => set((s) => {
    if (!s.activeSession) return s
    const msg: SwarmMessage = {
      agent: 'human', role: 'Intervention',
      message, round: s.activeSession.current_round,
      timestamp: new Date().toISOString(),
    }
    return {
      activeSession: {
        ...s.activeSession,
        messages: [...s.activeSession.messages, msg],
      }
    }
  }),

  clearActive: () => set({ activeSession: null }),
}))
