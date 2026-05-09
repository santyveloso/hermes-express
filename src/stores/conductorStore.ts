import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { createMission } from '../lib/bridge'

export interface MissionTask {
  id: string
  title: string
  description: string
  agentId?: string
  status: 'pending' | 'running' | 'done' | 'failed'
}

export interface Mission {
  id: string
  name: string
  goal: string
  status: 'idle' | 'decomposing' | 'running' | 'completed' | 'aborted'
  tasks: MissionTask[]
  agents: string[]
  startedAt: string
  completedAt?: string
  totalTokens: number
  artifacts: string[]
  runId?: string
  error?: string
}

interface ConductorStore {
  missions: Mission[]
  activeMissionId: string | null
  createMission: (goal: string) => Promise<string>
  updateMission: (id: string, updates: Partial<Mission>) => void
  removeMission: (id: string) => void
  setActive: (id: string | null) => void
  addArtifact: (missionId: string, artifact: string) => void
}

export const useConductorStore = create<ConductorStore>()(
  persist(
    (set) => ({
      missions: [],
      activeMissionId: null,

      createMission: async (goal) => {
        const id = `mission_${Date.now()}`
        const mission: Mission = {
          id, name: goal.slice(0, 50) + (goal.length > 50 ? '...' : ''),
          goal, status: 'decomposing', tasks: [], agents: [],
          startedAt: new Date().toISOString(),
          totalTokens: 0, artifacts: [],
        }
        set((s) => ({ missions: [...s.missions, mission], activeMissionId: id }))

        // Start the mission via bridge (creates a real Hermes run)
        try {
          const result = await createMission(goal)
          if (result?.ok) {
            set((s) => ({
              missions: s.missions.map(m =>
                m.id === id ? { ...m, status: 'running', runId: result.mission_id } : m
              ),
            }))
          } else {
            set((s) => ({
              missions: s.missions.map(m =>
                m.id === id ? { ...m, status: 'aborted', error: result?.error || 'Failed to start' } : m
              ),
            }))
          }
        } catch (e) {
          set((s) => ({
            missions: s.missions.map(m =>
              m.id === id ? { ...m, status: 'aborted', error: String(e) } : m
            ),
          }))
        }
        return id
      },

      updateMission: (id, updates) => set((s) => ({
        missions: s.missions.map(m => m.id === id ? { ...m, ...updates } : m)
      })),

      removeMission: (id) => set((s) => ({
        missions: s.missions.filter(m => m.id !== id),
        activeMissionId: s.activeMissionId === id ? null : s.activeMissionId,
      })),

      setActive: (id) => set({ activeMissionId: id }),

      addArtifact: (missionId, artifact) => set((s) => ({
        missions: s.missions.map(m =>
          m.id === missionId ? { ...m, artifacts: [...m.artifacts, artifact] } : m
        )
      })),
    }),
    { name: 'hermes-conductor' }
  )
)
