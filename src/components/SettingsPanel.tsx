import { useEffect, useState } from 'react'
import { useSettingsStore, type ThemeMode } from '../stores/settingsStore'
import { fetchModelCatalog, fetchSetupStatus, saveExpressSettings, type ModelCatalog, type SetupStatus } from '../lib/bridge'
import { useToastStore } from '../stores/toastStore'
import { motion } from 'motion/react'
import { Sun, Moon, Sparkles, Save, RotateCcw, Keyboard, Globe, Server, BookOpen, Type, Cpu, Search, Mic } from 'lucide-react'

const THEMES: { id: ThemeMode; label: string; icon: any; desc: string }[] = [
  { id: 'dark', label: 'Dark', icon: Moon, desc: 'Deep grays, easy on the eyes' },
  { id: 'light', label: 'Light', icon: Sun, desc: 'Clean white, high contrast' },
  { id: 'scifi', label: 'SciFi', icon: Sparkles, desc: 'Cyberpunk HUD, cyan neon' },
]

export default function SettingsPanel() {
  const { settings, updateSettings, resetSettings } = useSettingsStore()
  const addToast = useToastStore((s) => s.addToast)
  const [catalog, setCatalog] = useState<ModelCatalog>({ providers: [], flat: [] })
  const [setupStatus, setSetupStatus] = useState<SetupStatus | null>(null)
  const [saving, setSaving] = useState(false)
  const [modelSearch, setModelSearch] = useState('')

  useEffect(() => {
    fetchModelCatalog().then(setCatalog).catch(() => { /* bridge may be unavailable */ })
    fetchSetupStatus().then((status) => {
      if (!status) return
      setSetupStatus(status)
      updateSettings({
        apiEndpoint: status.gateway_base || settings.apiEndpoint,
        vaultPath: status.vault_path || settings.vaultPath,
        includePaths: status.include_paths || settings.includePaths,
      })
    }).catch(() => { /* bridge may be unavailable */ })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleSaveSettings = async () => {
    setSaving(true)
    const result = await saveExpressSettings({
      apiEndpoint: settings.apiEndpoint,
      apiKey: settings.apiKey,
      vaultPath: settings.vaultPath,
      includePaths: settings.includePaths,
    })
    setSaving(false)
    if (!result.ok) {
      addToast(`Could not save settings: ${result.error || 'unknown error'}`, 'error', 5000)
      return
    }
    if (result.config) setSetupStatus(result.config)
    addToast('Settings saved to .env. Restart dev server if endpoint/API key changed.', 'success', 5000)
  }

  // Apply theme on change
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme)
    try { localStorage.setItem('hermes-express-landing-theme', settings.theme) } catch {}
  }, [settings.theme])

  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-2xl mx-auto space-y-6 pb-12">
        {/* Header */}
        <div>
          <h1 className="text-base font-semibold text-[var(--theme-text)]">Settings</h1>
          <p className="text-sm text-[var(--theme-muted)] mt-0.5">Configure your Hermes Express experience</p>
        </div>

        {/* Theme */}
        <Section icon={Sparkles} title="Theme">
          <div className="grid grid-cols-3 gap-2">
            {THEMES.map((t) => {
              const Icon = t.icon
              const active = settings.theme === t.id
              return (
                <button key={t.id} onClick={() => updateSettings({ theme: t.id })}
                  className={`flex flex-col items-center gap-2 p-3 rounded-2xl border transition-all ${
                    active
                      ? 'border-[var(--theme-accent)] bg-[var(--theme-accent)]/10 shadow-[inset_0_1px_2px_rgba(255,255,255,0.3)]'
                      : 'border-[var(--theme-glass-border)] bg-[var(--theme-card)]/50 hover:border-[var(--theme-accent)]/50'
                  } active:scale-95`}>
                  <Icon className={`w-5 h-5 ${active ? 'text-[var(--theme-accent)]' : 'text-[var(--theme-muted)]'}`} />
                  <span className={`text-xs font-medium ${active ? 'text-[var(--theme-accent)]' : 'text-[var(--theme-text)]'}`}>{t.label}</span>
                  <span className="text-[10px] text-[var(--theme-muted)] text-center">{t.desc}</span>
                </button>
              )
            })}
          </div>
        </Section>

        {/* Connection */}
        <Section icon={Globe} title="Connection">
          <div className="space-y-3">
            <InputField label="API Endpoint" value={settings.apiEndpoint} onChange={(v) => updateSettings({ apiEndpoint: v })}
              placeholder="http://localhost:8642" icon={Server} />
            <InputField label="API Key (optional)" value={settings.apiKey} onChange={(v) => updateSettings({ apiKey: v })}
              placeholder="sk-..." type="password" icon={LockIcon} />
            <div className="flex items-center gap-2 rounded-xl bg-[var(--theme-panel)] border border-[var(--theme-border)] px-4 py-2.5">
              <div className={`w-2 h-2 rounded-full ${setupStatus?.api_key_present ? 'bg-[var(--theme-success)]' : 'bg-[var(--theme-warning)]'}`} />
              <span className="text-xs text-[var(--theme-text)]">Gateway</span>
              <code className="text-xs font-mono text-[var(--theme-accent)]">{setupStatus?.gateway_base || settings.apiEndpoint}</code>
            </div>
            {setupStatus?.env_path && (
              <p className="text-[10px] text-[var(--theme-muted)]">
                Saved config: <code>{setupStatus.env_path}</code>
              </p>
            )}
          </div>
        </Section>

        {/* Vault */}
        <Section icon={BookOpen} title="Paths">
          <div className="space-y-3">
            <InputField label="Vault Path" value={settings.vaultPath} onChange={(v) => updateSettings({ vaultPath: v })}
              placeholder="/path/to/your/vault" icon={BookOpen} />
            <InputField label="Extra Project/Context Paths" value={settings.includePaths} onChange={(v) => updateSettings({ includePaths: v })}
              placeholder="/path/to/repo,/path/to/docs" icon={BookOpen} />
            <p className="text-[10px] text-[var(--theme-muted)] mt-1.5">
              Vault is used by the Vault Browser. Extra paths are saved for agents/setup prompts so each machine can include its own repos/docs.
            </p>
            {setupStatus?.vault_path && (
              <p className={`text-[10px] ${setupStatus.vault_exists ? 'text-[var(--theme-success)]' : 'text-[var(--theme-warning)]'}`}>
                {setupStatus.vault_exists ? 'Vault path exists' : 'Vault path not found'}: <code>{setupStatus.vault_path}</code>
              </p>
            )}
          </div>
        </Section>

        {/* Default Model */}
        <Section icon={Cpu} title="Default Model">
          <p className="text-xs text-[var(--theme-muted)]">Model used for new chat sessions. Change per-session from the chat header.</p>
          <div className="space-y-2">
            <div className="flex items-center gap-2 rounded-xl bg-[var(--theme-panel)] border border-[var(--theme-border)] px-3 py-2">
              <Search className="w-3.5 h-3.5 text-[var(--theme-muted)] shrink-0" />
              <input
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Search GPT, Codex, OpenCode Go..."
                className="flex-1 bg-transparent border-none outline-none text-xs text-[var(--theme-text)] placeholder-[var(--theme-muted)]"
              />
            </div>
            <select
              value={settings.model}
              onChange={(e) => updateSettings({ model: e.target.value })}
              className="w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2.5 text-xs text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
            >
              {!catalog.flat.find(m => m.id === settings.model) && (
                <option value={settings.model}>{settings.model}</option>
              )}
              {catalog.providers
                .map(group => ({
                  ...group,
                  models: group.models.filter(m => {
                    const q = modelSearch.trim().toLowerCase()
                    return !q || m.id.toLowerCase().includes(q) || group.label.toLowerCase().includes(q)
                  }),
                }))
                .filter(group => group.models.length > 0)
                .map(group => (
                  <optgroup key={group.id} label={group.label}>
                    {group.models.map(m => (
                      <option key={`${m.provider}:${m.id}`} value={m.id}>{m.id}</option>
                    ))}
                  </optgroup>
                ))}
            </select>
          </div>
        </Section>

        {/* Language */}
        <Section icon={Globe} title="Language">
          <div className="space-y-2">
            <select
              value={settings.locale}
              onChange={(e) => updateSettings({ locale: e.target.value })}
              className="w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2.5 text-xs text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
            >
              <option value="en">English</option>
              <option value="pt">Português (Portugal)</option>
            </select>
            <p className="text-[10px] text-[var(--theme-muted)]">
              Changes apply immediately. UI text will reload in the selected language.
            </p>
          </div>
        </Section>

        {/* Display */}
        <Section icon={Type} title="Display">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-[var(--theme-text)] mb-1.5">Chat Content Width</label>
              <div className="flex gap-2">
                {(['normal', 'wide', 'full'] as const).map((w) => (
                  <button key={w}
                    onClick={() => updateSettings({ chatWidth: w })}
                    className={`flex-1 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
                      settings.chatWidth === w
                        ? 'bg-[var(--theme-accent)] text-white'
                        : 'bg-[var(--theme-panel)] text-[var(--theme-muted)] hover:bg-[var(--theme-card)]'
                    }`}>
                    {w === 'normal' ? '900px' : w === 'wide' ? '1200px' : 'Full'}
                  </button>
                ))}
              </div>
            </div>
            <ToggleField label="Auto-title sessions from first message" checked={settings.autoTitle}
              onChange={(v) => updateSettings({ autoTitle: v })} />
          </div>
        </Section>

        {/* Voice */}
        <Section icon={Mic} title="Voice & Dictation">
          <div className="space-y-2">
            <div>
              <label className="block text-xs font-medium text-[var(--theme-text)] mb-1.5">Dictation Language</label>
              <select
                value={settings.voiceLang}
                onChange={(e) => updateSettings({ voiceLang: e.target.value })}
                className="w-full rounded-xl border border-[var(--theme-border)] bg-[var(--theme-panel)] px-3 py-2.5 text-xs text-[var(--theme-text)] outline-none focus:border-[var(--theme-accent)]"
              >
                <option value="en-US">English (US)</option>
                <option value="en-GB">English (UK)</option>
                <option value="pt-PT">Português (Portugal)</option>
                <option value="pt-BR">Português (Brasil)</option>
                <option value="es-ES">Español</option>
                <option value="fr-FR">Français</option>
                <option value="de-DE">Deutsch</option>
                <option value="it-IT">Italiano</option>
                <option value="ja-JP">日本語</option>
                <option value="zh-CN">中文 (简体)</option>
                <option value="ko-KR">한국어</option>
              </select>
            </div>
            <p className="text-[10px] text-[var(--theme-muted)]">
              Uses Web Speech API (Chrome/Edge/Safari). Falls back to local Whisper or OpenAI Whisper API.
            </p>
          </div>
        </Section>

        {/* Keyboard Shortcuts */}
        <Section icon={Keyboard} title="Keyboard Shortcuts">
          <div className="space-y-1.5">
            {SHORTCUTS.map((s) => (
              <div key={s.key} className="flex items-center justify-between py-1.5">
                <span className="text-sm text-[var(--theme-text)]">{s.label}</span>
                <kbd className="px-2 py-0.5 rounded-md bg-[var(--theme-panel)] border border-[var(--theme-border)] text-[11px] font-mono text-[var(--theme-muted)]">
                  {s.key}
                </kbd>
              </div>
            ))}
          </div>
        </Section>

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <button onClick={handleSaveSettings} disabled={saving}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--theme-accent)] text-white text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-opacity">
            <Save className="w-4 h-4" /> {saving ? 'Saving…' : 'Save Settings'}
          </button>
          <button onClick={resetSettings}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--theme-panel)] border border-[var(--theme-border)] text-[var(--theme-text)] text-sm hover:bg-[var(--theme-card)] transition-colors">
            <RotateCcw className="w-4 h-4" /> Reset Defaults
          </button>
        </div>

        <p className="text-[10px] text-[var(--theme-muted)] pt-4 border-t border-[var(--theme-border)]">
          Hermes Express v0.7.0 · Settings persist locally and can be saved to .env for this machine
        </p>
      </motion.div>
    </div>
  )
}

function Section({ icon: Icon, title, children }: { icon: any; title: string; children: React.ReactNode }) {
  return (
    <div className="glass-card rounded-2xl p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Icon className="w-4 h-4 text-[var(--theme-accent)]" />
        <h2 className="text-sm font-semibold text-[var(--theme-text)]">{title}</h2>
      </div>
      {children}
    </div>
  )
}

function InputField({ label, value, onChange, placeholder, type, icon: Icon }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string; icon?: any
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-[var(--theme-text)] mb-1">{label}</label>
      <div className="flex items-center gap-2 glass-recessed rounded-xl px-3 py-2 focus-within:border-[var(--theme-accent)] transition-colors">
        {Icon && <Icon className="w-4 h-4 text-[var(--theme-muted)] shrink-0" />}
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} type={type || 'text'}
          className="flex-1 bg-transparent border-none outline-none text-sm text-[var(--theme-text)] placeholder-[var(--theme-muted)]" />
      </div>
    </div>
  )
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
      <rect x="3" y="11" width="18" height="11" rx="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M7 11V7a5 5 0 0110 0v4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function ToggleField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between cursor-pointer">
      <span className="text-sm text-[var(--theme-text)]">{label}</span>
      <button
        onClick={() => onChange(!checked)}
        className={`relative w-9 h-5 rounded-full transition-colors ${checked ? 'bg-[var(--theme-accent)]' : 'bg-[var(--theme-panel)] border border-[var(--theme-border)]'}`}>
        <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </button>
    </label>
  )
}

const SHORTCUTS = [
  { key: 'Ctrl+N', label: 'New chat' },
  { key: 'Ctrl+1-6', label: 'Switch views (Chat, Tasks, Agents...)' },
  { key: 'Ctrl+K', label: 'Search sessions' },
  { key: 'Ctrl+Shift+E', label: 'Emergency controls' },
  { key: 'Escape', label: 'Close modal / panel' },
  { key: 'Enter', label: 'Send message' },
  { key: 'Shift+Enter', label: 'New line in message' },
]
