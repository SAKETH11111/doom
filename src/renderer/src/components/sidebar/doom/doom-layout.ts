import { DoomBotRow, DoomNeedRow, DoomThreadRow, DoomWorkerRow } from './DoomRow'

export type DoomSection = 'needs' | 'bots' | 'threads' | 'settled' | 'snoozed'

/** The whole layout: move a line to move its section. Leave out `needs` and those threads stay under Threads. */
export const DOOM_ORDER: readonly DoomSection[] = ['needs', 'bots', 'threads', 'settled', 'snoozed']

/** The whole row design: swap a component and its data, menu, keys and hover card stay. */
export const DOOM_ROWS = {
  need: DoomNeedRow,
  bot: DoomBotRow,
  worker: DoomWorkerRow,
  thread: DoomThreadRow
}
