// Vault API — reads the Obsidian vault via Tauri IPC or bridge fallback
import { invoke } from '@tauri-apps/api/core'

const isTauri = typeof window !== 'undefined' && ('__TAURI__' in window || '__TAURI_INTERNALS__' in window)
const BRIDGE_BASE = isTauri ? 'http://localhost:8643' : '/bridge'
const API_KEY = import.meta.env.VITE_HERMES_API_KEY || ''
const DEV_VAULT_ROOT = import.meta.env.VITE_OBSIDIAN_VAULT_PATH || '~/Documents/Obsidian Vault'

function headers(): Record<string, string> {
  const h: Record<string, string> = {}
  if (API_KEY) h['Authorization'] = `Bearer ${API_KEY}`
  return h
}

export interface VaultEntry {
  name: string
  path: string
  is_dir: boolean
  is_markdown: boolean
  size: number
}

async function bridgeFetch(path: string): Promise<any> {
  try {
    const res = await fetch(`${BRIDGE_BASE}${path}`, { headers: headers() })
    if (!res.ok) return null
    return await res.json()
  } catch { return null }
}

export async function getVaultRoot(): Promise<string> {
  if (isTauri) {
    try { return await invoke<string>('get_vault_root') } catch {}
  }
  // Try bridge
  const data = await bridgeFetch('/v1/vault/root')
  if (data?.root) return data.root
  return DEV_VAULT_ROOT
}

export async function listVaultFiles(path: string): Promise<VaultEntry[]> {
  if (isTauri) {
    try { return await invoke<VaultEntry[]>('list_vault_files', { path }) } catch {}
  }
  // Bridge fallback
  const data = await bridgeFetch(`/v1/vault/list?path=${encodeURIComponent(path)}`)
  return data?.entries || []
}

// Resolve a relative vault path against the vault root
async function resolveVaultPath(relative: string): Promise<string> {
  const root = await getVaultRoot()
  const normalized = relative.startsWith('/') ? relative.slice(1) : relative
  return root.endsWith('/') ? `${root}${normalized}` : `${root}/${normalized}`
}

export async function readVaultFile(path: string): Promise<string> {
  // Resolve relative paths against vault root
  const resolved = path.startsWith('/') ? path : await resolveVaultPath(path)
  if (isTauri) {
    try { return await invoke<string>('read_vault_file', { path: resolved }) } catch {}
  }
  // Bridge fallback
  const data = await bridgeFetch(`/v1/vault/read?path=${encodeURIComponent(resolved)}`)
  return data?.content || '# Error\nCould not read file.'
}

export async function searchVault(query: string, root?: string): Promise<VaultEntry[]> {
  if (isTauri) {
    try {
      const vaultRoot = root || await getVaultRoot()
      return await invoke<VaultEntry[]>('search_vault', { path: vaultRoot, query })
    } catch {}
  }
  const data = await bridgeFetch(`/v1/vault/search?q=${encodeURIComponent(query)}&root=${encodeURIComponent(root || '')}`)
  return data?.results || []
}
