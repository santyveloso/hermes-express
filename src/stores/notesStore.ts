import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface Note {
  id: string
  text: string
  timestamp: number
}

interface NotesState {
  notes: Note[]
  addNote: (text: string) => void
  deleteNote: (id: string) => void
  editNote: (id: string, text: string) => void
}

export const useNotesStore = create<NotesState>()(
  persist(
    (set) => ({
      notes: [],
      addNote: (text) =>
        set((state) => ({
          notes: [
            { id: Date.now().toString(), text: text.trim(), timestamp: Date.now() },
            ...state.notes,
          ],
        })),
      deleteNote: (id) =>
        set((state) => ({
          notes: state.notes.filter((n) => n.id !== id),
        })),
      editNote: (id, text) =>
        set((state) => ({
          notes: state.notes.map((n) =>
            n.id === id ? { ...n, text: text.trim(), timestamp: Date.now() } : n
          ),
        })),
    }),
    {
      name: 'hermes-desktop-quick-notes',
    }
  )
)
