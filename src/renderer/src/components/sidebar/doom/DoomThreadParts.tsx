import { useState } from 'react'
import { AlarmClockOff, Check, Undo2 } from 'lucide-react'
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu'
import { SnoozeMenuButton } from '@/components/sidebar/threads/snooze/SnoozeMenuButton'
import { OpenThreadMenuItems } from '@/components/sidebar/threads/unified/OpenThreadMenuItems'
import { RowActionButton } from '@/components/sidebar/threads/unified/RowDoneButton'
import { ThreadHoverCard } from '@/components/sidebar/threads/unified/ThreadHoverCard'
import { placeholderTabId } from '@/components/sidebar/threads/unified/thread-archive-rule'
import { useThreadRowFacts } from '@/components/sidebar/threads/unified/thread-row-facts'
import { UnifiedThreadMenu } from '@/components/sidebar/threads/unified/UnifiedThreadMenu'
import {
  useUnifiedThreads,
  type UnifiedThreadActions
} from '@/components/sidebar/threads/unified/unified-threads-store'
import type { SidebarThread } from '@/components/sidebar/threads/thread-record'
import { useBotHostOffline } from '@/lib/bot-host-views'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { Bot } from '#shared/bot-types'
import { BotRowMenuFooter, BotRowMenuItems } from '../../bots/sidebar/rows/BotRowContextMenu'
import type { DoomBot, DoomItem } from './doom-day'
import type { DoomRowKind } from './DoomSidebarView'
import { offerUndo } from './doom-undo'

const BUSY = new Set<DoomItem['state']>(['asks', 'working', 'waiting', 'stalled'])

/** Its row leaves the open list for another key once its tab closes, so undo looks it up again. */
function unsettle(paneKey: string, historyKey: string | undefined): void {
  const { archived, actions } = useUnifiedThreads.getState()
  const row = archived.find(
    (each) => each.paneKey === paneKey || (historyKey && each.saved?.key === historyKey)
  )
  actions?.restore(row?.paneKey ?? paneKey)
}

/** Orca's thread actions; the three that take a row away can be taken back with one key. */
export function withUndo(actions: UnifiedThreadActions, t: Translate): UnifiedThreadActions {
  return {
    ...actions,
    archive(paneKey) {
      const historyKey = useUnifiedThreads.getState().records.get(paneKey)?.key
      actions.archive(paneKey)
      offerUndo(t('doom.sidebar.settled', 'Settled'), () => unsettle(paneKey, historyKey))
    },
    async snooze(thread, until) {
      const asleep = await actions.snooze(thread, until)
      if (asleep) {
        offerUndo(t('doom.sidebar.snoozed', 'Snoozed'), () => actions.wake(thread.paneKey))
      }
      return asleep
    }
  }
}

function snoozable(thread: SidebarThread): boolean {
  const { records, threadPanes } = useUnifiedThreads.getState()
  const record = records.get(thread.paneKey)
  return (
    !thread.plainTerminal &&
    threadPanes.get(thread.paneKey) !== 'closing' &&
    !placeholderTabId(thread.paneKey) &&
    !(record?.tabOnly && !record.boundPane)
  )
}

export function DoomThreadActions({
  item,
  thread,
  kind,
  actions
}: {
  item: DoomItem
  thread: SidebarThread
  kind: DoomRowKind
  actions: UnifiedThreadActions
}): React.JSX.Element {
  const t = useTranslate()
  const [snoozeOpen, setSnoozeOpen] = useState(false)
  const { paneKey } = thread
  if (kind === 'snoozed') {
    return (
      <RowActionButton
        label={t('threads.snooze.wake', 'Wake thread')}
        onAct={() => actions.wake(paneKey)}
      >
        <AlarmClockOff className="size-3.5" />
      </RowActionButton>
    )
  }
  if (kind === 'settled') {
    return (
      <span data-doom-settle="" className="flex">
        <RowActionButton
          label={t('doom.sidebar.unsettle', 'Unsettle')}
          onAct={() => actions.restore(paneKey)}
        >
          <Undo2 className="size-3.5" />
        </RowActionButton>
      </span>
    )
  }
  return (
    <>
      {snoozable(thread) ? (
        <SnoozeMenuButton
          paneKey={paneKey}
          open={snoozeOpen}
          onOpenChange={setSnoozeOpen}
          title={item.title}
          onSnooze={(until) => void actions.snooze(thread, until)}
          woke={false}
        />
      ) : null}
      {/* Orca refuses Done while a thread runs or asks. */}
      {BUSY.has(item.state) ? null : (
        <span data-doom-settle="" className="flex">
          <RowActionButton
            label={t('doom.sidebar.settle', 'Settle')}
            onAct={() => actions.archive(paneKey)}
          >
            <Check className="size-3.5" />
          </RowActionButton>
        </span>
      )}
    </>
  )
}

/** Orca's own menu and hover card around our row, so branch, review, ports and notes stay one step away. */
export function DoomThreadShell({
  item,
  thread,
  kind,
  actions,
  children
}: {
  item: DoomItem
  thread: SidebarThread
  kind: DoomRowKind
  actions: UnifiedThreadActions
  children: React.JSX.Element
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false)
  const facts = useThreadRowFacts(
    thread,
    kind === 'settled',
    true,
    kind === 'snoozed' ? 'snoozed' : undefined
  )
  return (
    <ThreadHoverCard
      thread={thread}
      facts={{ ...facts, agent: item.model ?? facts.agent }}
      suppressed={menuOpen}
    >
      <div data-thread-hover-trigger="">
        <UnifiedThreadMenu
          thread={thread}
          actions={actions}
          archived={kind === 'settled'}
          doneDisabled={BUSY.has(item.state) ? 'running' : undefined}
          snooze={kind === 'snoozed' ? 'snoozed' : snoozable(thread) ? 'available' : 'unavailable'}
          onOpenChange={setMenuOpen}
          openThreadItems={thread.saved ? undefined : <OpenThreadMenuItems thread={thread} />}
        >
          {/* The menu needs an element that takes its handlers. */}
          <div>{children}</div>
        </UnifiedThreadMenu>
      </div>
    </ThreadHoverCard>
  )
}

/** A bot's right-click menu, as Orca's own sidebar has it. */
export function DoomBotShell({
  entry,
  bot,
  children
}: {
  entry: DoomBot
  bot: Bot
  children: React.JSX.Element
}): React.JSX.Element {
  const offline = useBotHostOffline(bot.hostId)
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div>{children}</div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <BotRowMenuItems bot={bot} home={entry.home} offline={offline} />
        <BotRowMenuFooter bot={bot} offline={offline} />
      </ContextMenuContent>
    </ContextMenu>
  )
}
