import { useState, useEffect, useCallback, useRef } from 'react'
import { WifiOff, RefreshCw } from 'lucide-react'
import { t } from '../lib/i18n'

const BRIDGE_BASE = 'http://127.0.0.1:8643'
const PROBE_INTERVAL_MS = 3000
const FAIL_THRESHOLD = 2

/**
 * Connection state singleton for cross-component notifications.
 * Other components (tasks, chat) can subscribe to know when the bridge recovers.
 */
let _bridgeListeners: Array<(connected: boolean) => void> = []
export function onBridgeReconnect(fn: (connected: boolean) => void) {
  _bridgeListeners.push(fn)
  return () => { _bridgeListeners = _bridgeListeners.filter(l => l !== fn) }
}

function notifyListeners(connected: boolean) {
  _bridgeListeners.forEach(fn => fn(connected))
}

async function probeBridge(): Promise<boolean> {
  try {
    const res = await fetch(`${BRIDGE_BASE}/v1/status`, {
      signal: AbortSignal.timeout(2000),
    })
    return res.ok
  } catch {
    return false
  }
}

export default function OfflineBanner() {
  const [visible, setVisible] = useState(false)
  const [checking, setChecking] = useState(false)
  const failCount = useRef(0)
  const wasOffline = useRef(false)

  const check = useCallback(async () => {
    if (checking) return
    setChecking(true)
    try {
      const ok = await probeBridge()
      if (!ok) {
        failCount.current++
        if (failCount.current >= FAIL_THRESHOLD && !wasOffline.current) {
          wasOffline.current = true
          setVisible(true)
          notifyListeners(false)
        }
      } else {
        if (wasOffline.current) {
          // Reconnected!
          wasOffline.current = false
          setVisible(false)
          notifyListeners(true)
        }
        failCount.current = 0
      }
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    const id = setInterval(check, PROBE_INTERVAL_MS)
    check() // immediate first check
    return () => clearInterval(id)
  }, [check])

  const handleRetry = useCallback(async () => {
    setChecking(true)
    try {
      const ok = await probeBridge()
      if (ok) {
        wasOffline.current = false
        setVisible(false)
        notifyListeners(true)
        failCount.current = 0
      }
    } finally {
      setChecking(false)
    }
  }, [])

  if (!visible) return null

  return (
    <div className="fixed top-0 left-0 right-0 z-[9999] bg-[var(--theme-danger)]/90 backdrop-blur-sm text-white px-4 py-2 flex items-center justify-between shadow-lg animate-slide-down">
      <div className="flex items-center gap-2 text-sm font-medium">
        <WifiOff className="w-4 h-4" strokeWidth={2.5} />
        <span>{t('offline_title')}</span>
        <span className="text-xs opacity-80">· {t('offline_detail')}</span>
      </div>
      <button
        onClick={handleRetry}
        disabled={checking}
        className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-xs font-medium transition-colors disabled:opacity-50"
      >
        <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
        {checking ? t('offline_checking') : t('offline_button')}
      </button>
    </div>
  )
}
