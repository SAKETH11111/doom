import { useCallback, useMemo, useState, type ComponentProps } from 'react'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { WorktreeJumpPalette } from '@/components/worktree-jump/worktree-jump-palette-preload'
import { useTranslate } from '@/i18n/use-translate'
import { useShortcutLabel } from '@/lib/keyboard/useShortcutLabel'
import { selectFrontTab } from '@/store/slices/tabs/active-tab-selection'
import { appStoreActions } from '@/store/actions'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { findBotGroupRoom } from '#shared/bots/groups/bot-group'
import { botGroupMemberBots } from '#shared/bots/groups/bot-group-roster'
import type { Bot } from '#shared/bot-types'
import { folderWorkspaceKey } from '#shared/workspace/identity/workspace-scope'
import { SharedBotRequestRows } from '../../bots/sharing/SharedBotRequestRows'
import { useBotWindowScopedLists } from '../../bots/hosts/bot-window-scope'
import { SeveredTerminalDaemonBanner } from '../../maintenance/terminal-daemon/SeveredTerminalDaemonBanner'
import { StalledTerminalDaemonBanner } from '../../maintenance/terminal-daemon/StalledTerminalDaemonBanner'
import { UnkeptTerminalsBanner } from '../../maintenance/terminal-daemon/UnkeptTerminalsBanner'
import { LocalGitToolchainScanBanner } from '../../repo/toolchain/LocalGitToolchainScanBanner'
import { UnifiedNewButton } from '../chrome/UnifiedNewButton'
import { SidebarLoadingStatus } from '../SidebarLoadingStatus'
import { CustomSnoozeDialogHost } from '../threads/snooze/CustomSnoozeDialog'
import { useThreadListShortcuts } from '../threads/unified/use-thread-list-shortcuts'
import { useUnifiedThreadActions } from '../threads/unified/unified-threads-store'
import { focusActiveWorkspaceSurfaceFromSidebar } from '../worktree-list/navigation/focus-workspace-surface'
import { selectSidebarCycleOrigin } from '../worktree-list/navigation/sidebar-keyboard-cycle-state'
import { arrangeDay, type DoomBot, type DoomItem } from './doom-day'
import { DOOM_ORDER } from './doom-layout'
import { DoomBotProbe } from './DoomBotProbe'
import { DoomGroupProbe } from './DoomGroupProbe'
import { DoomHoverCard } from './DoomHoverCard'
import { DoomSidebarView, type DoomRowParts } from './DoomSidebarView'
import { DoomBotShell, DoomThreadActions, DoomThreadShell, withUndo } from './DoomThreadParts'
import { useDoomThreads } from './use-doom-threads'

function selectFrontRoom(state: Parameters<typeof selectFrontTab>[0]): string | null {
  const tab = selectFrontTab(state)
  return tab?.contentType === 'room' ? tab.entityId : null
}

const cycleFields = ['activeView', 'activeWorkspaceKey', 'activeWorktreeId'] as const

/** Doom's sidebar on Orca's data. What it shows where is `doom-layout`. */
export function DoomSidebar({ onOpen }: { onOpen: () => void }): React.JSX.Element {
  const t = useTranslate()
  const live = useUnifiedThreadActions()
  const actions = useMemo(() => live && withUndo(live, t), [live, t])
  const { threads, settled, snoozed, frontKey } = useDoomThreads()
  const { allBots, savedEntries, groups } = useBotWindowScopedLists(false)
  const [reads, setReads] = useState<ReadonlyMap<string, DoomBot>>(() => new Map())
  const onRead = useCallback((id: string, read: DoomBot | null) => {
    setReads((previous) => {
      const next = new Map(previous)
      if (read) {
        next.set(id, read)
      } else {
        next.delete(id)
      }
      return next
    })
  }, [])
  const bots = savedEntries.flatMap(({ id }) => {
    const read = reads.get(id)
    return read ? [read] : []
  })
  const roomId = useAppStoreFields(
    [
      'activeView',
      'activeWorkspaceKey',
      'activeWorktreeId',
      'activeGroupIdByWorktree',
      'groupsByWorktree',
      'unifiedTabsByWorktree'
    ],
    selectFrontRoom
  )
  const front = useAppStoreFields(cycleFields, selectSidebarCycleOrigin)
  const frontBot = savedEntries.find((entry) =>
    roomId
      ? entry.kind === 'group' && entry.group.id === findBotGroupRoom(groups, roomId)?.group.id
      : folderWorkspaceKey(entry.home.id) === front
  )
  const day = arrangeDay(
    {
      bots,
      threads: threads.map((item) => withOpen(item, actions?.open)),
      settled: settled.map((item) => withOpen(item, actions?.open)),
      snoozed: snoozed.map(({ item, until }) => ({ item: withOpen(item, actions?.open), until }))
    },
    DOOM_ORDER.includes('needs')
  )
  const steps = [...day.needs, ...day.threads].flatMap(({ thread }) =>
    thread && !thread.saved ? [thread] : []
  )
  const parts: DoomRowParts = actions
    ? {
        actions: (item, kind) =>
          item.thread ? (
            <DoomThreadActions item={item} thread={item.thread} kind={kind} actions={actions} />
          ) : null,
        wrap: (item, kind, row) =>
          item.thread ? (
            <DoomThreadShell item={item} thread={item.thread} kind={kind} actions={actions}>
              {row}
            </DoomThreadShell>
          ) : (
            <DoomHoverCard item={item}>{row}</DoomHoverCard>
          ),
        wrapBot: (entry, row) =>
          entry.bot ? (
            <DoomBotShell entry={entry} bot={entry.bot}>
              {row}
            </DoomBotShell>
          ) : (
            row
          )
      }
    : {}
  return (
    <>
      <CustomSnoozeDialogHost />
      {savedEntries.map((entry) =>
        entry.kind === 'bot' ? (
          <DoomBotProbe
            key={entry.id}
            id={entry.id}
            bot={entry.bot}
            home={entry.home}
            onOpen={onOpen}
            onRead={onRead}
          />
        ) : (
          <GroupReader
            key={entry.id}
            id={entry.id}
            group={entry.group}
            home={entry.home}
            bots={allBots}
            onOpen={onOpen}
            onRead={onRead}
          />
        )
      )}
      {actions ? <Steps threads={steps} frontKey={frontKey} open={actions.open} /> : null}
      {actions ? (
        <DoomSidebarView
          day={day}
          currentKey={frontBot?.id ?? frontKey}
          tools={<Tools />}
          notices={
            <>
              <SeveredTerminalDaemonBanner />
              <StalledTerminalDaemonBanner />
              <UnkeptTerminalsBanner />
              <LocalGitToolchainScanBanner />
              <SharedBotRequestRows />
            </>
          }
          onLeave={focusActiveWorkspaceSurfaceFromSidebar}
          {...parts}
        />
      ) : (
        <SidebarLoadingStatus section="workspaces" delayMs={350} />
      )}
    </>
  )
}

const withOpen = (
  item: DoomItem,
  open: ((thread: NonNullable<DoomItem['thread']>) => void) | undefined
): DoomItem => ({ ...item, open: () => item.thread && open?.(item.thread) })

/** Orca's next, previous, focus and number shortcuts, over the rows in our order. */
function Steps({
  threads,
  frontKey,
  open
}: {
  threads: Parameters<typeof useThreadListShortcuts>[0]['threads']
  frontKey: string | undefined
  open: Parameters<typeof useThreadListShortcuts>[0]['open']
}): null {
  useThreadListShortcuts({
    scroller: document.querySelector<HTMLElement>('[data-doom-sidebar]'),
    threads,
    selectedKey: frontKey,
    open
  })
  return null
}

function Tools(): React.JSX.Element {
  const t = useTranslate()
  const label = t('auto.components.sidebar.SidebarNav.80611a8b10', 'Search')
  const shortcut = useShortcutLabel('worktree.palette')
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost-muted"
            size="icon-xs"
            type="button"
            aria-label={label}
            onPointerEnter={WorktreeJumpPalette.preload}
            onClick={() => appStoreActions.openModal('worktree-palette')}
          >
            <Search className="size-3.5" strokeWidth={1.75} />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6}>
          {label}
          {shortcut ? <span className="ml-1.5 text-background/60">{shortcut}</span> : null}
        </TooltipContent>
      </Tooltip>
      <UnifiedNewButton />
    </>
  )
}

function GroupReader({
  bots,
  ...props
}: Omit<ComponentProps<typeof DoomGroupProbe>, 'members'> & {
  bots: readonly Bot[]
}): React.JSX.Element {
  const { group } = props
  const members = useMemo(() => botGroupMemberBots(group, bots), [group, bots])
  return <DoomGroupProbe {...props} members={members} />
}
