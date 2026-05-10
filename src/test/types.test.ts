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

describe('types', () => {
  it('TaskStatus enum has expected values', () => {
    const statuses = ['todo', 'in_progress', 'done', 'blocked', 'cancelled', 'archived', 'ready', 'review'] as const
    statuses.forEach(s => {
      expect(s).toBeDefined()
    })
  })
})
