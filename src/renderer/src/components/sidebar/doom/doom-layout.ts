import { DoomBotRow, DoomWorkerRow } from './DoomRow'
import { DoomThreadRow } from './DoomThreadRow'

export type DoomSection = 'bots' | 'threads' | 'settled' | 'snoozed'

/** The whole layout: move a line to move its section. */
export const DOOM_ORDER: readonly DoomSection[] = ['bots', 'threads', 'settled', 'snoozed']

/** The whole row design: swap a component and its data, menu, keys and hover card stay. */
export const DOOM_ROWS = {
  bot: DoomBotRow,
  worker: DoomWorkerRow,
  thread: DoomThreadRow
}
