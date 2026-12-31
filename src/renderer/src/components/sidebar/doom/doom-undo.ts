import { create } from 'zustand'

type Notice = { label: string; undo: () => void }

const SHOWN_MS = 10_000

export const useDoomUndo = create<{ notice: Notice | null }>(() => ({ notice: null }))

let timer: ReturnType<typeof setTimeout> | undefined

export function offerUndo(label: string, undo: () => void): void {
  clearTimeout(timer)
  useDoomUndo.setState({ notice: { label, undo } })
  timer = setTimeout(() => useDoomUndo.setState({ notice: null }), SHOWN_MS)
}

/** False with nothing to undo, so the key press can go elsewhere. */
export function undoLast(): boolean {
  const { notice } = useDoomUndo.getState()
  if (!notice) {
    return false
  }
  clearTimeout(timer)
  useDoomUndo.setState({ notice: null })
  notice.undo()
  return true
}
