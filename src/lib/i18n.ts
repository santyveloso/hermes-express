/**
 * Hermes Express i18n — lightweight translation system.
 * 
 * Usage:
 *   import { t, setLocale, getLocale } from '../lib/i18n'
 *   t('settings_title')  // returns translated string, falls back to English
 *   setLocale('pt')      // switch at runtime
 * 
 * Language detection: navigator.language on first load, falls back to 'en'.
 * Stored in localStorage for persistence across reloads.
 */

type TranslationMap = Record<string, string>

const LOCALES: Record<string, TranslationMap> = {
  en: {
    // App chrome
    app_name: 'Hermes Express',
    app_title: 'Hermes Express — AI Task & Chat',
    tab_chat: 'Chat',
    tab_tasks: 'Tasks',
    tab_vault: 'Vault',
    tab_dashboard: 'Dashboard',
    tab_agents: 'Agents',
    tab_swarm: 'Swarm',
    tab_cron: 'Cron',
    tab_settings: 'Settings',
    tab_archive: 'Archive',

    // Chat
    chat_placeholder: 'Type a message...',
    chat_send: 'Send',
    chat_speak: 'Speak',
    chat_stop: 'Stop',
    chat_thinking: 'Thinking...',
    chat_connecting: 'Connecting...',
    chat_empty_title: 'What can I help with?',
    chat_empty_subtitle: 'Start a conversation with your AI assistant',
    chat_no_session: 'Select a session or start a new one',
    chat_new: 'New conversation',
    chat_clear: 'Clear conversation',
    chat_delete: 'Delete session',
    chat_rename: 'Rename',
    chat_search: 'Search sessions...',
    chat_draft_saved: 'Draft saved',

    // Tasks
    tasks_title: 'Task Board',
    tasks_new: 'New task',
    tasks_search: 'Search tasks...',
    tasks_no_tasks: 'No tasks yet',
    tasks_no_filter: 'No tasks match this filter',
    tasks_column_triage: 'Triage',
    tasks_column_todo: 'To Do',
    tasks_column_ready: 'Ready',
    tasks_column_in_progress: 'In Progress',
    tasks_column_review: 'Review',
    tasks_column_blocked: 'Blocked',
    tasks_column_done: 'Done',
    tasks_column_archived: 'Archived',
    tasks_all: 'All',
    tasks_run: 'Run',
    tasks_start: 'Start',
    tasks_stop: 'Stop',
    tasks_archive: 'Archive',
    tasks_delete: 'Delete',
    tasks_edit: 'Edit',
    tasks_detail: 'Details',
    tasks_no_agents: 'No agents assigned',
    tasks_moved: 'Moved to',
    tasks_completed: 'Task completed',
    tasks_failed: 'Task failed',
    tasks_running: 'Running...',
    tasks_waiting: 'Waiting for agents...',
    tasks_detail_runs: 'Task runs',
    tasks_detail_output: 'Output',
    tasks_detail_events: 'Events',
    tasks_detail_no_output: 'No output yet',
    tasks_detail_stale: 'This run appears stale — no recent events',
    tasks_form_title_label: 'Title',
    tasks_form_desc_label: 'Description',
    tasks_form_assignee_label: 'Assign to',
    tasks_form_status_label: 'Status',
    tasks_form_cancel: 'Cancel',
    tasks_form_create: 'Create task',
    tasks_form_save: 'Save',

    // Agents
    agents_title: 'Agent Pool',
    agents_idle: 'Idle',
    agents_running: 'Running',
    agents_stopped: 'Stopped',
    agents_frozen: 'Frozen',
    agents_error: 'Error',
    agents_start: 'Start',
    agents_stop: 'Stop',
    agents_freeze: 'Freeze',
    agents_unfreeze: 'Unfreeze',
    agents_reset: 'Reset',
    agents_no_agents: 'No agents available',
    agents_pid: 'PID',
    agents_model: 'Model',
    agents_uptime: 'Uptime',

    // Dashboard
    dashboard_title: 'Dashboard',
    dashboard_agents: 'Active Agents',
    dashboard_tasks: 'Active Tasks',
    dashboard_sessions: 'Sessions',
    dashboard_connected: 'Connected',
    dashboard_disconnected: 'Disconnected',
    dashboard_health_ok: 'All systems normal',
    dashboard_health_warn: 'Some systems need attention',

    // TopBar / Notifications
    notifications_title: 'Notifications',
    notifications_empty: 'No notifications',
    notifications_mark_read: 'Mark all read',
    notifications_task_completed: 'Task completed',
    notifications_agent_error: 'Agent error',
    notifications_cron_completed: 'Cron job completed',

    // Offline banner
    offline_title: 'Connection lost',
    offline_detail: 'The bridge is unreachable. Reconnecting...',
    offline_button: 'Retry now',
    offline_checking: 'Checking...',

    // Settings
    settings_title: 'Settings',
    settings_theme: 'Theme',
    settings_dark: 'Dark',
    settings_light: 'Light',
    settings_system: 'System',
    settings_language: 'Language',
    settings_api_key: 'API Key',
    settings_version: 'Version',

    // Suggestion chips
    chat_suggestion_summarize: 'Summarize my tasks for today',
    chat_suggestion_new_task: 'Create a new task',
    chat_suggestion_plan_week: 'Help me plan my week',
    chat_suggestion_whats_new: "What's new?",

    // Slash commands
    chat_slash_commands: 'Commands',
    chat_slash_task: '/task [title] — Create a task',
    chat_slash_help: '/help — Show help',
    chat_slash_clear: '/clear — Clear chat',

    // Empty State
    empty_state_suggestions: 'Try starting with:',

    // Common
    common_loading: 'Loading...',
    common_error: 'Error',
    common_retry: 'Retry',
    common_cancel: 'Cancel',
    common_confirm: 'Confirm',
    common_save: 'Save',
    common_delete: 'Delete',
    common_close: 'Close',
    common_back: 'Back',
    common_search: 'Search...',
    common_no_results: 'No results',
    common_yes: 'Yes',
    common_no: 'No',
    common_unknown: 'Unknown',
    common_copied: 'Copied!',
  },

  pt: {
    // App chrome
    app_name: 'Hermes Express',
    app_title: 'Hermes Express — Chat e Tarefas com IA',
    tab_chat: 'Chat',
    tab_tasks: 'Tarefas',
    tab_vault: 'Vault',
    tab_dashboard: 'Painel',
    tab_agents: 'Agentes',
    tab_swarm: 'Swarm',
    tab_cron: 'Cron',
    tab_settings: 'Definições',
    tab_archive: 'Arquivo',

    // Chat
    chat_placeholder: 'Escreve uma mensagem...',
    chat_send: 'Enviar',
    chat_speak: 'Falar',
    chat_stop: 'Parar',
    chat_thinking: 'A pensar...',
    chat_connecting: 'A conectar...',
    chat_empty_title: 'Com o que posso ajudar?',
    chat_empty_subtitle: 'Inicia uma conversa com o teu assistente AI',
    chat_no_session: 'Seleciona uma sessão ou começa uma nova',
    chat_new: 'Nova conversa',
    chat_clear: 'Limpar conversa',
    chat_delete: 'Apagar sessão',
    chat_rename: 'Renomear',
    chat_search: 'Procurar sessões...',
    chat_draft_saved: 'Rascunho guardado',

    // Tasks
    tasks_title: 'Quadro de Tarefas',
    tasks_new: 'Nova tarefa',
    tasks_search: 'Procurar tarefas...',
    tasks_no_tasks: 'Ainda não há tarefas',
    tasks_no_filter: 'Nenhuma tarefa corresponde ao filtro',
    tasks_column_triage: 'Triagem',
    tasks_column_todo: 'Por Fazer',
    tasks_column_ready: 'Pronto',
    tasks_column_in_progress: 'Em Progresso',
    tasks_column_review: 'Revisão',
    tasks_column_blocked: 'Bloqueado',
    tasks_column_done: 'Concluído',
    tasks_column_archived: 'Arquivado',
    tasks_all: 'Todas',
    tasks_run: 'Executar',
    tasks_start: 'Iniciar',
    tasks_stop: 'Parar',
    tasks_archive: 'Arquivar',
    tasks_delete: 'Apagar',
    tasks_edit: 'Editar',
    tasks_detail: 'Detalhes',
    tasks_no_agents: 'Nenhum agente atribuído',
    tasks_moved: 'Movido para',
    tasks_completed: 'Tarefa concluída',
    tasks_failed: 'Tarefa falhou',
    tasks_running: 'A executar...',
    tasks_waiting: 'À espera de agentes...',
    tasks_detail_runs: 'Execuções',
    tasks_detail_output: 'Resultado',
    tasks_detail_events: 'Eventos',
    tasks_detail_no_output: 'Ainda sem resultado',
    tasks_detail_stale: 'Esta execução parece estar presa — sem eventos recentes',
    tasks_form_title_label: 'Título',
    tasks_form_desc_label: 'Descrição',
    tasks_form_assignee_label: 'Atribuir a',
    tasks_form_status_label: 'Estado',
    tasks_form_cancel: 'Cancelar',
    tasks_form_create: 'Criar tarefa',
    tasks_form_save: 'Guardar',

    // Agents
    agents_title: 'Pool de Agentes',
    agents_idle: 'Parado',
    agents_running: 'A executar',
    agents_stopped: 'Parado',
    agents_frozen: 'Congelado',
    agents_error: 'Erro',
    agents_start: 'Iniciar',
    agents_stop: 'Parar',
    agents_freeze: 'Congelar',
    agents_unfreeze: 'Descongelar',
    agents_reset: 'Reiniciar',
    agents_no_agents: 'Nenhum agente disponível',
    agents_pid: 'PID',
    agents_model: 'Modelo',
    agents_uptime: 'Ativo há',

    // Dashboard
    dashboard_title: 'Painel',
    dashboard_agents: 'Agentes Ativos',
    dashboard_tasks: 'Tarefas Ativas',
    dashboard_sessions: 'Sessões',
    dashboard_connected: 'Ligado',
    dashboard_disconnected: 'Desligado',
    dashboard_health_ok: 'Tudo normal',
    dashboard_health_warn: 'Alguns sistemas precisam de atenção',

    // TopBar / Notifications
    notifications_title: 'Notificações',
    notifications_empty: 'Sem notificações',
    notifications_mark_read: 'Marcar todas como lidas',
    notifications_task_completed: 'Tarefa concluída',
    notifications_agent_error: 'Erro de agente',
    notifications_cron_completed: 'Cron concluído',

    // Offline banner
    offline_title: 'Ligação perdida',
    offline_detail: 'O bridge está inacessível. A reconectar...',
    offline_button: 'Tentar agora',
    offline_checking: 'A verificar...',

    // Settings
    settings_title: 'Definições',
    settings_theme: 'Tema',
    settings_dark: 'Escuro',
    settings_light: 'Claro',
    settings_system: 'Sistema',
    settings_language: 'Idioma',
    settings_api_key: 'Chave API',
    settings_version: 'Versão',

    // Suggestion chips
    chat_suggestion_summarize: 'Resumir as minhas tarefas de hoje',
    chat_suggestion_new_task: 'Criar uma nova tarefa',
    chat_suggestion_plan_week: 'Ajuda-me a planear a semana',
    chat_suggestion_whats_new: 'Novidades?',

    // Slash commands
    chat_slash_commands: 'Comandos',
    chat_slash_task: '/task [título] — Criar uma tarefa',
    chat_slash_help: '/help — Mostrar ajuda',
    chat_slash_clear: '/clear — Limpar chat',

    // Empty State
    empty_state_suggestions: 'Sugestões:',

    // Common
    common_loading: 'A carregar...',
    common_error: 'Erro',
    common_retry: 'Tentar de novo',
    common_cancel: 'Cancelar',
    common_confirm: 'Confirmar',
    common_save: 'Guardar',
    common_delete: 'Apagar',
    common_close: 'Fechar',
    common_back: 'Voltar',
    common_search: 'Procurar...',
    common_no_results: 'Sem resultados',
    common_yes: 'Sim',
    common_no: 'Não',
    common_unknown: 'Desconhecido',
    common_copied: 'Copiado!',
  },
}

const STORAGE_KEY = 'hermes-locale'
const DEFAULT_LOCALE = 'en'

function detectLocale(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    if (stored && LOCALES[stored]) return stored
  } catch {}
  // navigator.language returns 'pt-PT', we strip to 'pt'
  const lang = (navigator.language || '').split('-')[0]
  if (lang === 'pt') return 'pt'
  if (LOCALES[lang]) return lang
  return DEFAULT_LOCALE
}

let _currentLocale = detectLocale()

export function getLocale(): string {
  return _currentLocale
}

export function setLocale(locale: string): void {
  if (!LOCALES[locale]) {
    console.warn(`[i18n] Unknown locale: ${locale}, falling back to en`)
    locale = DEFAULT_LOCALE
  }
  _currentLocale = locale
  try {
    localStorage.setItem(STORAGE_KEY, locale)
  } catch {}
  document.documentElement.lang = locale === 'pt' ? 'pt-PT' : locale
}

export function t(key: string, fallback?: string): string {
  const map = LOCALES[_currentLocale]
  if (map && key in map) return map[key]
  // Fallback to English
  const en = LOCALES['en']
  if (en && key in en) return en[key]
  return fallback ?? key
}

export function getAvailableLocales(): { code: string; label: string }[] {
  return [
    { code: 'en', label: 'English' },
    { code: 'pt', label: 'Português (Portugal)' },
  ]
}

// Set initial locale on load
setLocale(_currentLocale)
