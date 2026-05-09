import { useEffect } from 'react'
import { useSettingsStore } from '../stores/settingsStore'
import { setLocale } from '../lib/i18n'

/**
 * Watches the settings locale and syncs it to the i18n system.
 * Renders nothing — pure side-effect component.
 */
export default function I18nProvider({ children }: { children: React.ReactNode }) {
  const locale = useSettingsStore(s => s.settings.locale)

  useEffect(() => {
    setLocale(locale)
    document.documentElement.lang = locale === 'pt' ? 'pt-PT' : 'en'
  }, [locale])

  return <>{children}</>
}
