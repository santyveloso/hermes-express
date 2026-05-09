import { create } from 'zustand'
import {
  type CronJob,
  type CronJobInput,
  fetchCronJobs,
  createCronJob,
  updateCronJob,
  deleteCronJob,
  pauseCronJob,
  resumeCronJob,
  runCronJob,
} from '../lib/cron'

interface CronStore {
  jobs: CronJob[]
  loading: boolean
  error: string | null
  busyIds: Record<string, boolean>
  fetchJobs: () => Promise<void>
  createJob: (input: CronJobInput) => Promise<boolean>
  updateJob: (id: string, input: CronJobInput) => Promise<boolean>
  deleteJob: (id: string) => Promise<boolean>
  pauseJob: (id: string) => Promise<boolean>
  resumeJob: (id: string) => Promise<boolean>
  runJob: (id: string) => Promise<boolean>
}

function messageFromError(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export const useCronStore = create<CronStore>((set, get) => ({
  jobs: [],
  loading: false,
  error: null,
  busyIds: {},

  fetchJobs: async () => {
    set({ loading: true, error: null })
    try {
      const jobs = await fetchCronJobs()
      set({ jobs, loading: false })
    } catch (error) {
      set({ error: messageFromError(error), loading: false })
    }
  },

  createJob: async (input) => {
    set({ loading: true, error: null })
    try {
      await createCronJob(input)
      await get().fetchJobs()
      return true
    } catch (error) {
      set({ error: messageFromError(error), loading: false })
      return false
    }
  },

  updateJob: async (id, input) => {
    set((state) => ({ busyIds: { ...state.busyIds, [id]: true }, error: null }))
    try {
      await updateCronJob(id, input)
      await get().fetchJobs()
      set((state) => ({ busyIds: { ...state.busyIds, [id]: false } }))
      return true
    } catch (error) {
      set((state) => ({ error: messageFromError(error), busyIds: { ...state.busyIds, [id]: false } }))
      return false
    }
  },

  deleteJob: async (id) => {
    set((state) => ({ busyIds: { ...state.busyIds, [id]: true }, error: null }))
    try {
      await deleteCronJob(id)
      set((state) => ({
        jobs: state.jobs.filter((job) => job.id !== id),
        busyIds: { ...state.busyIds, [id]: false },
      }))
      return true
    } catch (error) {
      set((state) => ({ error: messageFromError(error), busyIds: { ...state.busyIds, [id]: false } }))
      return false
    }
  },

  pauseJob: async (id) => {
    set((state) => ({ busyIds: { ...state.busyIds, [id]: true }, error: null }))
    try {
      await pauseCronJob(id)
      await get().fetchJobs()
      set((state) => ({ busyIds: { ...state.busyIds, [id]: false } }))
      return true
    } catch (error) {
      set((state) => ({ error: messageFromError(error), busyIds: { ...state.busyIds, [id]: false } }))
      return false
    }
  },

  resumeJob: async (id) => {
    set((state) => ({ busyIds: { ...state.busyIds, [id]: true }, error: null }))
    try {
      await resumeCronJob(id)
      await get().fetchJobs()
      set((state) => ({ busyIds: { ...state.busyIds, [id]: false } }))
      return true
    } catch (error) {
      set((state) => ({ error: messageFromError(error), busyIds: { ...state.busyIds, [id]: false } }))
      return false
    }
  },

  runJob: async (id) => {
    set((state) => ({ busyIds: { ...state.busyIds, [id]: true }, error: null }))
    try {
      await runCronJob(id)
      await get().fetchJobs()
      set((state) => ({ busyIds: { ...state.busyIds, [id]: false } }))
      return true
    } catch (error) {
      set((state) => ({ error: messageFromError(error), busyIds: { ...state.busyIds, [id]: false } }))
      return false
    }
  },
}))
