// Audio recording and speech-to-text utilities
// Uses Web Speech API for real-time dictation (Chrome/Edge/Safari).
// Falls back to OpenAI Whisper API if VITE_OPENAI_API_KEY is set.

export function isSpeechSupported(): boolean {
  return !!(
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition
  )
}

export type SpeechResultCallback = (text: string, isFinal: boolean) => void
export type SpeechErrorCallback = (error: string) => void

// Web Speech API real-time dictation
export class SpeechToText {
  private recognition: any = null
  private running = false
  private onResult: SpeechResultCallback
  private onError: SpeechErrorCallback

  constructor(onResult: SpeechResultCallback, onError: SpeechErrorCallback) {
    this.onResult = onResult
    this.onError = onError
  }

  start(lang = 'en-US'): Promise<void> {
    return new Promise((resolve, reject) => {
      const API =
        (window as any).SpeechRecognition ||
        (window as any).webkitSpeechRecognition

      if (!API) {
        const err = 'Speech recognition not supported'
        this.onError(err)
        reject(new Error(err))
        return
      }

      this.recognition = new API()
      this.recognition.continuous = true
      this.recognition.interimResults = true
      this.recognition.lang = lang

      this.recognition.onstart = () => {
        this.running = true
        resolve()
      }

      this.recognition.onresult = (event: SpeechRecognitionEvent) => {
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript
          const isFinal = event.results[i].isFinal
          this.onResult(transcript, isFinal)
        }
      }

      this.recognition.onerror = (event: any) => {
        this.onError(event.error || 'recognition error')
        if (!this.running) reject(new Error(event.error || 'recognition error'))
        this.running = false
      }

      this.recognition.onend = () => {
        this.running = false
      }

      try {
        this.recognition.start()
      } catch (e: any) {
        this.onError(e.message || 'Failed to start recognition')
        reject(e)
      }
    })
  }

  stop() {
    if (this.recognition && this.running) {
      try {
        this.recognition.stop()
      } catch {
        // already stopped
      }
      this.running = false
    }
  }

  destroy() {
    this.stop()
    this.recognition = null
  }
}

// Fallback: record audio via MediaRecorder, send to local Whisper (via bridge)
export async function transcribeWithBridge(
  blob: Blob
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(',')[1]
      fetch('http://localhost:8643/v1/audio/transcriptions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio_base64: base64, mime_type: blob.type }),
      })
        .then((r) => r.json())
        .then((data) => {
          if (data.error) reject(new Error(data.error))
          else resolve(data.text || '')
        })
        .catch(reject)
    }
    reader.onerror = () => reject(new Error('Failed to read audio blob'))
    reader.readAsDataURL(blob)
  })
}

// Fallback: send audio to OpenAI Whisper API
export async function transcribeWithWhisper(
  blob: Blob,
  apiKey: string
): Promise<string> {
  const formData = new FormData()
  formData.append('file', blob, 'recording.webm')
  formData.append('model', 'whisper-1')

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: formData,
  })

  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error(`Whisper error ${res.status}: ${text}`)
  }

  const data = await res.json()
  return data.text || ''
}

// MediaRecorder-based audio capture (Whisper fallback)
export class AudioCapture {
  private mediaRecorder: MediaRecorder | null = null
  private stream: MediaStream | null = null
  private chunks: Blob[] = []

  async startRecording(): Promise<void> {
    this.chunks = []
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    this.mediaRecorder = new MediaRecorder(this.stream, {
      mimeType: MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4',
    })

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data)
    }

    this.mediaRecorder.start()
  }

  stopRecording(): Promise<Blob> {
    return new Promise((resolve, reject) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
        reject(new Error('Not recording'))
        return
      }

      this.mediaRecorder.onstop = () => {
        this.cleanup()
        const blob = new Blob(this.chunks, {
          type: this.mediaRecorder?.mimeType || 'audio/webm',
        })
        resolve(blob)
      }

      this.mediaRecorder.stop()
    })
  }

  private cleanup() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop())
      this.stream = null
    }
    this.mediaRecorder = null
  }

  destroy() {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      this.mediaRecorder.stop()
    }
    this.cleanup()
  }
}
