import type { Bot } from '#shared/bot-types'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import type { FolderWorkspace } from '#shared/folder-workspaces/folder-workspace-types'
import type { SidebarThread } from '../threads/thread-record'

export type DoomState =
  /** These two need the user. */
  | 'asks'
  | 'failed'
  /** Running now. */
  | 'working'
  /** Open, but paused on something other than the user. */
  | 'waiting'
  /** Said to be running, with no sign of life. */
  | 'stalled'
  /** Failed, and the user has seen it or its bot handles it. */
  | 'stopped'
  /** Finished, not seen yet. */
  | 'new'
  | 'quiet'

export type DoomItem = {
  key: string
  /** Its agent's pane, when it has one here. */
  pane?: string
  title: string
  state: DoomState
  /** What it asks, or why it stopped. */
  line?: string
  /** When its state began. */
  at: number
  /** Where it runs. */
  machine?: string
  /** Its agent and model, for the hover card. */
  model?: string
  bot?: Bot
  open?: () => void
  /** Absent for a bot's work, which has no Done or Snooze of its own. */
  thread?: SidebarThread
}

export type DoomBot = {
  key: string
  name: string
  home: FolderWorkspace
  bot?: Bot
  group?: { group: BotGroup; members: readonly Bot[] }
  unread: boolean
  /** Answering in a chat of its own, apart from its workers. */
  replying: boolean
  needs: readonly DoomItem[]
  workers: readonly DoomItem[]
  open: () => void
}

export type DoomDay = {
  needs: readonly DoomItem[]
  bots: readonly DoomBot[]
  threads: readonly DoomItem[]
  settled: readonly DoomItem[]
  snoozed: readonly { item: DoomItem; until: number }[]
}

const needsYou = ({ state }: DoomItem): boolean => state === 'asks' || state === 'failed'
export const isBusy = ({ state }: DoomItem): boolean =>
  state === 'working' || state === 'waiting' || state === 'stalled'

/** Questions before failures. The longest wait comes first, so a new one never moves the row under the pointer. */
const byNeed = (a: DoomItem, b: DoomItem): number =>
  Number(a.state === 'failed') - Number(b.state === 'failed') || a.at - b.at

const WORKER_ORDER: Record<DoomState, number> = {
  asks: 0,
  failed: 1,
  stopped: 2,
  stalled: 3,
  working: 4,
  waiting: 5,
  new: 6,
  quiet: 7
}

/** What went wrong first, then what runs, oldest first. */
export const sortWorkers = (workers: readonly DoomItem[]): DoomItem[] =>
  workers.toSorted((a, b) => WORKER_ORDER[a.state] - WORKER_ORDER[b.state] || a.at - b.at)

/** With `lifted`, what needs the user is listed apart; without it, those threads stay among the others. */
export function arrangeDay(
  { bots, threads, settled, snoozed }: Omit<DoomDay, 'needs'>,
  lifted: boolean
): DoomDay {
  // Orca also lists a bot's asking worker as a thread of its own; the bot's says whose it is.
  const botPanes = new Set(
    bots.flatMap((bot) => [...bot.needs, ...bot.workers].flatMap(({ pane }) => pane ?? []))
  )
  const own = threads.filter(({ pane }) => pane === undefined || !botPanes.has(pane))
  return {
    needs: [...own, ...bots.flatMap((bot) => bot.needs)].filter(needsYou).toSorted(byNeed),
    bots,
    threads: own.filter((item) => !lifted || !needsYou(item)).toSorted((a, b) => b.at - a.at),
    settled,
    snoozed
  }
}

/** The mark that speaks for a closed list: a job gone silent outranks one that runs. */
export function liveState(items: readonly DoomItem[]): DoomState | undefined {
  const states = new Set(items.map(({ state }) => state))
  return (['stalled', 'working', 'waiting'] as const).find((state) => states.has(state))
}
