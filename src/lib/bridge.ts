// Hermes Express Bridge API — connects to the companion bridge server
// In dev: /bridge/* → proxy → localhost:8643
// In Tauri: direct localhost:8643

const isTauri = typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window)
const BRIDGE_BASE = isTauri ? 'http://localhost:8643' : '/bridge'
const API_KEY = import.meta.env.VITE_HERMES_API_KEY || ''

function headers(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' }
  if (API_KEY) h['Authorization'] = `Bearer ${API_KEY}`
  return h
}

export interface BridgeTask {
  id: string
  title: string
  description?: string
  status: string
  assignee_profile?: string
  priority?: string
  created_at?: string
  updated_at?: string
}

export interface BridgeAgent {
  id: string
  profile: string
  name: string
  model: string
  status: string
  tools_enabled: string[]
}

export async function fetchTasks(): Promise<BridgeTask[]> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks`, { headers: headers() })
    if (!res.ok) return []
    const data = await res.json()
    return data.tasks || []
  } catch { return [] }
}

export async function createTask(title: string, assignee?: string): Promise<string | null> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ title, assignee_profile: assignee }),
    })
    if (!res.ok) return null
    const data = await res.json()
    return data.task_id || null
  } catch { return null }
}

export async function completeTask(taskId: string): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${taskId}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify({ status: 'done' }),
    })
    return res.ok
  } catch { return false }
}

export async function updateTaskBridge(taskId: string, updates: { title?: string; assignee_profile?: string }): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${taskId}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify(updates),
    })
    return res.ok
  } catch { return false }
}

export async function deleteTaskBridge(taskId: string): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${taskId}`, {
      method: 'DELETE',
      headers: headers(),
    })
    return res.ok
  } catch { return false }
}

export async function fetchAgents(): Promise<BridgeAgent[]> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/agents`, { headers: headers() })
    if (!res.ok) return []
    const data = await res.json()
    return data.agents || []
  } catch { return [] }
}

export async function fetchBridgeStatus(): Promise<{ agents: BridgeAgent[]; task_count: number; agent_count: number }> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/status`, { headers: headers() })
    if (!res.ok) return { agents: [], task_count: 0, agent_count: 0 }
    return await res.json()
  } catch { return { agents: [], task_count: 0, agent_count: 0 } }
}

export interface ProfileConfig {
  name: string
  model: string
  provider?: string
  config?: Record<string, unknown>
}

export async function fetchProfileConfig(profile: string): Promise<ProfileConfig | null> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/profiles/${encodeURIComponent(profile)}/config`, { headers: headers() })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}

export interface ModelCatalogEntry {
  id: string
  provider: string
  label: string
  base_url?: string
}

export interface ModelCatalogProvider {
  id: string
  label: string
  models: ModelCatalogEntry[]
}

export interface ModelCatalog {
  providers: ModelCatalogProvider[]
  flat: ModelCatalogEntry[]
}

export const EMPTY_MODEL_CATALOG: ModelCatalog = { providers: [], flat: [] }

export async function fetchModelCatalog(): Promise<ModelCatalog> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/models/catalog`, { headers: headers() })
    if (!res.ok) return EMPTY_MODEL_CATALOG
    const data = await res.json()
    return {
      providers: Array.isArray(data.providers) ? data.providers : [],
      flat: Array.isArray(data.flat) ? data.flat : [],
    }
  } catch { return EMPTY_MODEL_CATALOG }
}

export function providerForModel(catalog: ModelCatalog, model: string): string | undefined {
  return catalog.flat.find((m) => m.id === model)?.provider
}

export async function updateProfileModel(profile: string, model: string, provider?: string): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/profiles/${encodeURIComponent(profile)}/config`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ model, provider }),
    })
    return res.ok
  } catch { return false }
}

// ── Swarm API ───────────────────────────────────────────────────

export interface SwarmConfig {
  question: string
  agents: { profile: string; role: string; model?: string }[]
  pattern: string
  max_rounds: number
}

export interface SwarmMessage {
  agent: string
  role: string
  message: string
  round: number
  timestamp: string
}

export interface SwarmSession {
  id: string
  question: string
  pattern: string
  max_rounds: number
  current_round: number
  status: string
  agents: { profile: string; role: string; model?: string }[]
  messages: SwarmMessage[]
  consensus?: string
  confidence?: number
  error?: string
  created_at: string
}

export async function startSwarm(config: SwarmConfig): Promise<{ swarm_id: string } | null> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/swarm`, {
      method: 'POST', headers: headers(),
      body: JSON.stringify(config),
    })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}

export async function getSwarmStatus(swarmId: string): Promise<SwarmSession | null> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/swarm/${swarmId}`, { headers: headers() })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}
