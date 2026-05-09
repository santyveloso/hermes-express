// Dashboard metrics — fetches from Hermes API server + bridge

import { apiFetch } from './api'

export interface HealthDetailed {
  status: string
  platform?: string
  gateway_state?: string
  platforms?: Record<string, { state: string; error_code?: string | null; error_message?: string | null; updated_at?: string }>
  active_agents?: number
  exit_reason?: string | null
  updated_at?: string
  pid?: number
}

export interface ModelInfo {
  id: string
  object: string
  created?: number
  owned_by?: string
}

export interface Capabilities {
  object: string
  endpoints: Record<string, { method: string; path: string }>
}

export interface DashboardMetrics {
  health: HealthDetailed | null
  models: ModelInfo[]
  capabilities: Capabilities | null
  activeSessions: number
  uptime: string
  version: string
}

function formatUptime(updatedAt?: string): string {
  if (!updatedAt) return 'N/A'
  const then = new Date(updatedAt).getTime()
  const now = Date.now()
  const seconds = Math.floor((now - then) / 1000)
  if (seconds < 0) return '0m'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m`
  return `${seconds}s`
}

export async function fetchHealthDetailed(): Promise<HealthDetailed | null> {
  try {
    const res = await apiFetch('/health/detailed')
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function fetchModels(): Promise<ModelInfo[]> {
  try {
    const res = await apiFetch('/v1/models')
    if (!res.ok) return []
    const data = await res.json()
    return data.data || []
  } catch {
    return []
  }
}

export async function fetchCapabilities(): Promise<Capabilities | null> {
  try {
    const res = await apiFetch('/v1/capabilities')
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  }
}

export async function fetchDashboardMetrics(): Promise<DashboardMetrics> {
  const [health, models, capabilities, bridgeCatalog] = await Promise.all([
    fetchHealthDetailed(),
    fetchModels(),
    fetchCapabilities(),
    // Fetch bridge catalog as fallback for models list
    import('./bridge').then(m => m.fetchModelCatalog()).catch(() => null),
  ])

  // If gateway models are empty, use bridge catalog
  let resolvedModels = models
  if (resolvedModels.length === 0 && bridgeCatalog && bridgeCatalog.flat.length > 0) {
    resolvedModels = bridgeCatalog.flat.map((m: any) => ({
      id: m.id,
      object: 'model',
      owned_by: m.provider || 'bridge',
    }))
  }

  // Parse active sessions from platform states
  let activeSessions = 0
  if (health?.platforms) {
    Object.values(health.platforms).forEach((p: any) => {
      if (p.state === 'connected') activeSessions++
    })
  }

  return {
    health,
    models: resolvedModels,
    capabilities,
    activeSessions,
    uptime: formatUptime(health?.updated_at),
    version: health?.platform || 'hermes-agent',
  }
}
