import type { ReactNode } from 'react'
import { t } from '../lib/i18n'

interface EmptyStateExample {
  label: string
  onClick: () => void
}

interface EmptyStateProps {
  icon?: ReactNode
  title: string
  description?: string
  action?: {
    label: string
    onClick: () => void
  }
  examples?: EmptyStateExample[]
}

export default function EmptyState({ icon, title, description, action, examples }: EmptyStateProps) {
  return (
    <div className="flex-1 flex items-center justify-center p-8">
      <div className="text-center max-w-md space-y-6">
        {icon && (
          <div className="w-16 h-16 rounded-2xl bg-[var(--accent)]/10 flex items-center justify-center mx-auto">
            {icon}
          </div>
        )}
        <div className="space-y-2">
          <h2 className="text-lg font-semibold text-[var(--text-primary)]">{title}</h2>
          {description && (
            <p className="text-sm text-[var(--text-muted)] leading-relaxed">{description}</p>
          )}
        </div>
        {action && (
          <button
            onClick={action.onClick}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--accent)] text-white text-sm font-medium hover:opacity-90 transition-opacity"
          >
            {action.label}
          </button>
        )}
        {examples && examples.length > 0 && (
          <div className="pt-2 space-y-3">
            <p className="text-[11px] text-[var(--text-muted)] uppercase tracking-wider font-medium">
              {t('empty_state_suggestions')}
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {examples.map((ex, i) => (
                <button
                  key={i}
                  onClick={ex.onClick}
                  className="px-3.5 py-2 rounded-full border border-[var(--border)] bg-[var(--bg-secondary)] text-xs text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] hover:bg-[var(--accent)]/5 transition-all"
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
