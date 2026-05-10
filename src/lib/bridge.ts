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
  body?: string          // Hermes kanban uses 'body', not 'description'
  description?: string   // Frontend fallback
  status: string
  assignee?: string      // Kanban JSON field name
  assignee_profile?: string  // Frontend field name
  assignee_profiles?: string  // Comma-separated multi-agent field
  task_number?: number        // Sequential #1, #2, etc.
  priority?: number      // Kanban uses integer (0-2)
  created_at?: number    // Unix timestamp in seconds
  updated_at?: number    // Unix timestamp in seconds
}

export interface BridgeAgent {
  id: string
  profile: string
  name: string
  model: string
  status: string
  pid?: number
  uptime_seconds?: number
  tools_enabled: string[]
  can_start?: boolean
}

export async function fetchTasks(): Promise<BridgeTask[]> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks`, { headers: headers() })
    if (!res.ok) return []
    const data = await res.json()
    return data.tasks || []
  } catch { return [] }
}

export async function createTask(title: string, assignee?: string, description?: string, assigneeProfiles?: string[], status?: string): Promise<string | null> {
  try {
    const reqBody: Record<string, string> = { title }
    if (assignee) reqBody.assignee_profile = assignee
    if (description) reqBody.description = description
    if (assigneeProfiles && assigneeProfiles.length > 0) reqBody.assignee_profiles = assigneeProfiles.join(',')
    if (status) reqBody.status = status
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(reqBody),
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

export async function updateTaskBridge(taskId: string, updates: { title?: string; assignee_profile?: string; status?: string }): Promise<boolean> {
  try {
    // The kanban CLI only supports updating assignee (kanban assign) and marking done (kanban complete).
    // Title changes aren't supported server-side — only the store is updated locally.
    // Status changes (non-done) are persisted as display_status in bridge SQLite.
    const body: Record<string, string> = {}
    if ('assignee_profile' in updates) body['assignee_profile'] = updates.assignee_profile ?? ''
    if ('status' in updates && updates.status) body['status'] = updates.status
    if (Object.keys(body).length === 0) return true
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${taskId}`, {
      method: 'PATCH',
      headers: headers(),
      body: JSON.stringify(body),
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

export type AgentAction = 'start' | 'stop' | 'freeze' | 'unfreeze' | 'reset' | 'kill'

export interface AgentActionResult {
  ok: boolean
  profile: string
  status: string
  pid?: number
  error?: string
  note?: string
}

export async function agentAction(profile: string, action: AgentAction): Promise<AgentActionResult> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/agents/${encodeURIComponent(profile)}/${action}`, {
      method: 'POST',
      headers: headers(),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }))
      return { ok: false, profile, status: 'error', error: err.error || `HTTP ${res.status}` }
    }
    return await res.json()
  } catch (e) {
    return { ok: false, profile, status: 'error', error: String(e) }
  }
}

export async function fetchBridgeStatus(): Promise<{ agents: BridgeAgent[]; task_count: number; agent_count: number }> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/status`, { headers: headers() })
    if (!res.ok) return { agents: [], task_count: 0, agent_count: 0 }
    return await res.json()
  } catch { return { agents: [], task_count: 0, agent_count: 0 } }
}

export interface SetupStatus {
  setup_complete: boolean
  env_path: string
  gateway_base: string
  api_key_present: boolean
  hermes_home: string
  hermes_agent_root: string
  express_db: string
  kanban_db: string
  vault_path: string
  vault_exists: boolean
  include_paths: string
}

export async function fetchSetupStatus(): Promise<SetupStatus | null> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/setup/status`, { headers: headers() })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}

export async function saveExpressSettings(settings: {
  apiEndpoint: string
  apiKey: string
  vaultPath: string
  includePaths?: string
}): Promise<{ ok: boolean; error?: string; config?: SetupStatus }> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/setup/config`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify(settings),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` }
    return { ok: Boolean(data.ok), error: data.error, config: data.config }
  } catch (e) {
    return { ok: false, error: String(e) }
  }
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

export interface MissionResult {
  ok: boolean
  mission_id: string
  run: { id: string; status: string; output?: string }
  status: string
  error?: string
}

export async function createMission(goal: string): Promise<MissionResult | null> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/missions`, {
      method: 'POST', headers: headers(),
      body: JSON.stringify({ goal }),
    })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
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

export async function interveneSwarm(swarmId: string, message: string): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/swarm/${swarmId}/intervene`, {
      method: 'POST', headers: headers(),
      body: JSON.stringify({ message }),
    })
    return res.ok
  } catch { return false }
}

// ── Task results / archive ────────────────────────────────

export interface TaskResult {
  task_id: string
  task_number: number
  title: string
  summary: string
  files_changed: { path: string; additions?: number; deletions?: number }[]
  changelog: string
  agent_outputs: { agent: string; output?: string; error?: string }[]
  archived: number
  archived_at?: string
  created_at: string
  updated_at: string
}

export interface ArchiveList {
  items: TaskResult[]
  total: number
  page: number
  limit: number
}

export interface TaskRunEvent {
  id: string
  app_run_id: string
  event_type: string
  payload_json: string
  created_at: string
}

export interface TaskRun {
  id: string
  task_id: string
  session_id: string
  gateway_run_id?: string | null
  status: string
  model?: string
  input: string
  output?: string | null
  error?: string | null
  created_at: string
  updated_at: string
  events: TaskRunEvent[]
}

export async function startTaskExecution(taskId: string, profiles: string[], prompt: string, models?: Record<string, string>): Promise<{ ok: boolean; runs: { profile: string; model?: string; run_id?: string; status: string; error?: string }[]; error?: string }> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/execute`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ task_id: taskId, profiles, prompt, models }),
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok && data.ok !== false, runs: data.runs || [], error: data.error }
  } catch (e) {
    return { ok: false, runs: [], error: String(e) }
  }
}

export interface StopTaskResult {
  ok: boolean
  task_id: string
  stopped: { run_id: string; gateway_run_id?: string; status: string }[]
  count: number
}

export async function stopTask(taskId: string): Promise<StopTaskResult> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${encodeURIComponent(taskId)}/stop`, {
      method: 'POST',
      headers: headers(),
    })
    const data = await res.json().catch(() => ({}))
    return { ok: res.ok && data.ok === true, task_id: taskId, stopped: data.stopped || [], count: data.count || 0 }
  } catch (e) {
    return { ok: false, task_id: taskId, stopped: [], count: 0 }
  }
}

export async function fetchTaskRuns(taskId: string): Promise<TaskRun[]> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${encodeURIComponent(taskId)}/runs`, { headers: headers() })
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data.runs) ? data.runs : []
  } catch { return [] }
}

export async function fetchTaskResult(taskId: string): Promise<TaskResult | null> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${encodeURIComponent(taskId)}/result`, { headers: headers() })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}

export async function postTaskResult(taskId: string, data: { summary?: string; files_changed?: any[]; changelog?: string; agent_outputs?: any[] }): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${encodeURIComponent(taskId)}/result`, {
      method: 'POST', headers: headers(),
      body: JSON.stringify(data),
    })
    return res.ok
  } catch { return false }
}

export async function archiveTask(taskId: string): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/${encodeURIComponent(taskId)}/archive`, {
      method: 'POST', headers: headers(),
    })
    return res.ok
  } catch { return false }
}

export async function fetchArchiveList(page = 1, limit = 20, search = ''): Promise<ArchiveList> {
  try {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) })
    if (search) params.set('search', search)
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/archive?${params}`, { headers: headers() })
    if (!res.ok) return { items: [], total: 0, page, limit }
    return await res.json()
  } catch { return { items: [], total: 0, page, limit } }
}

export async function deleteArchiveTask(taskId: string): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/tasks/archive/${encodeURIComponent(taskId)}`, {
      method: 'DELETE', headers: headers(),
    })
    return res.ok
  } catch { return false }
}

export async function getSwarmStatus(swarmId: string): Promise<SwarmSession | null> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/swarm/${swarmId}`, { headers: headers() })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}
