import { describe, it, expect, beforeEach } from 'vitest'
import { t, setLocale, getLocale } from '../lib/i18n'

describe('i18n', () => {
  beforeEach(() => {
    setLocale('en')
  })

  it('returns English strings after setting en locale', () => {
    setLocale('en')
    expect(t('chat_placeholder')).toBe('Type a message...')
    expect(t('chat_send')).toBe('Send')
  })

  it('returns Portuguese strings after setting pt locale', () => {
    setLocale('pt')
    expect(t('chat_placeholder')).toBe('Escreve uma mensagem...')
    expect(t('chat_send')).toBe('Enviar')
  })

  it('returns key itself when translation is missing', () => {
    const result = t('nonexistent_key_xyz')
    expect(result).toBe('nonexistent_key_xyz')
  })

  it('shows fallback when provided and key is missing', () => {
    const result = t('nonexistent', 'fallback_text')
    expect(result).toBe('fallback_text')
  })

  it('has English translations for common keys', () => {
    setLocale('en')
    const keys = ['chat_send', 'settings', 'task_board', 'dashboard', 'vault_browser', 'chat_placeholder']
    keys.forEach(key => {
      expect(t(key)).toBeTruthy()
      expect(typeof t(key)).toBe('string')
    })
  })

  it('has Portuguese translations too', () => {
    setLocale('pt')
    const keys = ['chat_send', 'settings', 'task_board', 'dashboard', 'vault_browser', 'chat_placeholder']
    keys.forEach(key => {
      expect(t(key)).toBeTruthy()
    })
  })
})
