// Audio persistence — convert between blob/base64, manage blob URL cache across page loads

const audioUrlCache = new Map<string, string>() // messageId → blob URL

// Revive all audio URLs from persisted base64 data (call on page load)
export function reviveAudioUrls(messages: { id?: string; audioData?: string }[]): string[] {
  const created: string[] = []
  for (const msg of messages) {
    if (msg.id && msg.audioData && !audioUrlCache.has(msg.id)) {
      try {
        const blob = base64ToBlob(msg.audioData)
        const url = URL.createObjectURL(blob)
        audioUrlCache.set(msg.id, url)
        created.push(url)
      } catch { /* skip corrupt data */ }
    }
  }
  return created
}

// Get cached audio URL for a message, or create one from audioData
export function getAudioUrl(msg: { id?: string; audioUrl?: string; audioData?: string }): string | undefined {
  if (msg.audioUrl && !msg.audioUrl.startsWith('blob:null')) return msg.audioUrl
  if (msg.id && audioUrlCache.has(msg.id)) return audioUrlCache.get(msg.id)
  if (msg.audioData) {
    try {
      const blob = base64ToBlob(msg.audioData)
      const url = URL.createObjectURL(blob)
      if (msg.id) audioUrlCache.set(msg.id, url)
      return url
    } catch { return undefined }
  }
  return undefined
}

// Convert blob to base64 string (for localStorage persistence)
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const dataUrl = reader.result as string
      resolve(dataUrl.split(',')[1]) // strip data:audio/webm;base64, prefix
    }
    reader.onerror = () => reject(new Error('Failed to read blob'))
    reader.readAsDataURL(blob)
  })
}

function base64ToBlob(base64: string): Blob {
  const byteChars = atob(base64)
  const bytes = new Uint8Array(byteChars.length)
  for (let i = 0; i < byteChars.length; i++) {
    bytes[i] = byteChars.charCodeAt(i)
  }
  // Try to detect MIME from base64 header, default to webm
  return new Blob([bytes], { type: 'audio/webm' })
}

// Clean up all cached blob URLs (call on page unload)
export function cleanupAudioUrls() {
  for (const url of audioUrlCache.values()) {
    URL.revokeObjectURL(url)
  }
  audioUrlCache.clear()
}
