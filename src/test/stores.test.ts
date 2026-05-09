import { describe, it, expect } from 'vitest'
import { emptyStreamingState } from '../types'

describe('emptyStreamingState', () => {
  it('returns default values', () => {
    const state = emptyStreamingState()
    expect(state.isStreaming).toBe(false)
    expect(state.streamingContent).toBe('')
    expect(state.thinkingSteps).toEqual([])
    expect(state.statusMessage).toBe('')
  })
})
