import { useToastStore, type ToastType } from '../stores/toastStore'
import { CheckCircle, XCircle, Info, X } from 'lucide-react'

const ICONS: Record<ToastType, any> = {
  success: CheckCircle,
  error: XCircle,
  info: Info,
}

const COLORS: Record<ToastType, string> = {
  success: 'border-l-[var(--success)] bg-[var(--success)]/5',
  error: 'border-l-[var(--danger)] bg-[var(--danger)]/5',
  info: 'border-l-[var(--accent)] bg-[var(--accent)]/5',
}

const ICON_COLORS: Record<ToastType, string> = {
  success: 'text-[var(--success)]',
  error: 'text-[var(--danger)]',
  info: 'text-[var(--accent)]',
}

export default function ToastContainer() {
  const { toasts, removeToast } = useToastStore()

  if (toasts.length === 0) return null

  return (
    <div className="fixed bottom-16 right-4 z-[100] flex flex-col gap-2 max-w-sm">
      {toasts.map((toast) => {
        const Icon = ICONS[toast.type]
        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 px-4 py-3 rounded-xl border border-[var(--border)] shadow-xl backdrop-blur-md
              animate-slide-up ${COLORS[toast.type]}`}
            style={{ background: 'color-mix(in srgb, var(--bg-secondary) 95%, transparent)' }}
          >
            <Icon className={`w-4 h-4 mt-0.5 shrink-0 ${ICON_COLORS[toast.type]}`} />
            <p className="text-xs text-[var(--text-primary)] flex-1">{toast.message}</p>
            <button onClick={() => removeToast(toast.id)} className="p-0.5 rounded hover:bg-[var(--bg-hover)] text-[var(--text-muted)] shrink-0">
              <X className="w-3 h-3" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
