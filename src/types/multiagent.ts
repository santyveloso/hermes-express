// Task Board types

export type TaskStatus = 'todo' | 'ready' | 'in_progress' | 'review' | 'done'
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical'

export interface Task {
  id: string
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  assignee_profile?: string
  assignee_profiles?: string[]  // multiple agents for a task
  task_number?: number          // sequential #1, #2, #3
  model_override?: string
  tags: string[]
  parent_ids: string[]
  child_ids: string[]
  created_at: string
  updated_at: string
  deadline?: string
  order: number // for sorting within a column
}

export const COLUMNS: { id: TaskStatus; title: string; color: string }[] = [
  { id: 'todo', title: 'To Do', color: 'var(--text-muted)' },
  { id: 'ready', title: 'Ready', color: 'var(--accent)' },
  { id: 'in_progress', title: 'In Progress', color: 'var(--success)' },
  { id: 'review', title: 'Review', color: '#ffd600' },
  { id: 'done', title: 'Done', color: 'var(--success)' },
]

export const PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
}

export const PRIORITY_COLORS: Record<TaskPriority, string> = {
  low: 'var(--text-muted)',
  medium: 'var(--accent)',
  high: '#ff9800',
  critical: 'var(--danger)',
}

// Agent Pool types

export type AgentStatus = 'idle' | 'busy' | 'frozen' | 'stopped' | 'error' | 'starting'
export type AgentExecutionMode = 'in_turn' | 'background' | 'acp'

export interface AgentInstance {
  id: string
  profile: string
  name: string
  persona?: { name: string; emoji: string }
  model: string
  status: AgentStatus
  mode: AgentExecutionMode
  pid?: number
  current_task_id?: string
  started_at: string
  uptime_seconds: number
  token_usage: { prompt: number; completion: number; total: number }
  tools_enabled: string[]
  skills_loaded: string[]
  last_heartbeat: string
  // Extended fields for multi-agent architecture
  role?: string
  description?: string
  color?: string
}

// Swarm types

export type SwarmPattern = 'debate' | 'critic' | 'roleplay' | 'voting' | 'refinement'

export interface SwarmAgent {
  profile: string
  role: string
  model?: string
  color: string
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
  context?: string
  pattern: SwarmPattern
  max_rounds: number
  current_round: number
  status: 'starting' | 'running' | 'awaiting_human' | 'completed' | 'stopped' | 'error'
  agents: SwarmAgent[]
  messages: SwarmMessage[]
  consensus?: string
  confidence?: number
  created_at: string
}

// Used for EmergencyPanel

export interface EmergencyState {
  active: boolean
  stopped_at?: string
  reason?: string
}
