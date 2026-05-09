import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type ThemeMode = 'dark' | 'light' | 'scifi'

export interface Settings {
  theme: ThemeMode
  model: string
  apiKey: string
  vaultPath: string
  apiEndpoint: string
  chatWidth: 'normal' | 'wide' | 'full'
  autoTitle: boolean
  locale: string
}

interface SettingsStore {
  settings: Settings
  updateSettings: (partial: Partial<Settings>) => void
  resetSettings: () => void
}

const DEFAULTS: Settings = {
  theme: 'dark',
  model: 'hermes-agent',
  apiKey: '',
  vaultPath: import.meta.env.VITE_OBSIDIAN_VAULT_PATH || '~/Documents/Obsidian Vault',
  apiEndpoint: 'http://localhost:8642',
  chatWidth: 'normal',
  autoTitle: true,
  locale: 'en',
}

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      settings: { ...DEFAULTS },
      updateSettings: (partial) => set((s) => ({
        settings: { ...s.settings, ...partial }
      })),
      resetSettings: () => set({ settings: { ...DEFAULTS } }),
    }),
    { name: 'hermes-settings' }
  )
)
