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
  /** Out of usage, which only the user can change. */
  | 'limited'
  /** Finished, not seen yet. */
  | 'done'
  /** Something else not seen yet, such as a terminal's bell. */
  | 'unread'
  /** Back from a snooze. */
  | 'woke'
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
  /** When the user last wrote to it, which keeps its place in the list. */
  sent?: number
  project?: string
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
  bots: readonly DoomBot[]
  threads: readonly DoomItem[]
  settled: readonly DoomItem[]
  snoozed: readonly { item: DoomItem; until: number }[]
}

const NEWS: ReadonlySet<DoomState> = new Set([
  'asks',
  'failed',
  'limited',
  'done',
  'unread',
  'woke'
])
/** The user has something to answer or to see. */
export const isNews = ({ state }: DoomItem): boolean => NEWS.has(state)

const WORKER_ORDER: Record<DoomState, number> = {
  asks: 0,
  failed: 1,
  stopped: 2,
  stalled: 3,
  working: 4,
  waiting: 5,
  limited: 6,
  done: 7,
  unread: 7,
  woke: 7,
  quiet: 8
}

/** What went wrong first, then what runs, oldest first. */
export const sortWorkers = (workers: readonly DoomItem[]): DoomItem[] =>
  workers.toSorted((a, b) => WORKER_ORDER[a.state] - WORKER_ORDER[b.state] || a.at - b.at)

/** A thread keeps its place while it works, asks and finishes; only a new message moves it up. */
export function arrangeDay({ bots, threads, settled, snoozed }: DoomDay): DoomDay {
  // Orca also lists a bot's asking worker as a thread of its own; the bot's says whose it is.
  const botPanes = new Set(
    bots.flatMap((bot) => [...bot.needs, ...bot.workers].flatMap(({ pane }) => pane ?? []))
  )
  return {
    bots,
    threads: threads
      .filter(({ pane }) => pane === undefined || !botPanes.has(pane))
      .toSorted((a, b) => (b.sent ?? b.at) - (a.sent ?? a.at)),
    settled,
    snoozed
  }
}

/** The mark that speaks for a closed bot: a question first, then a job gone silent, then one that runs. */
export function liveState({ needs, workers, replying }: DoomBot): DoomState | undefined {
  if (needs.length > 0) {
    return 'asks'
  }
  const states = new Set(workers.map(({ state }) => state))
  return (
    (['stalled', 'working', 'waiting'] as const).find((state) => states.has(state)) ??
    (replying ? 'working' : undefined)
  )
}
