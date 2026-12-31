import { useLayoutEffect, useMemo } from 'react'
import { openBotHomeTab, useListedBotItemsNeedingOwner } from '@/lib/bot-catalog'
import { botHostTarget } from '@/lib/bot-hosts'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { useShallow } from '@/store/shallow'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import type { Bot } from '#shared/bot-types'
import type { BotChatTreeWorker } from '#shared/bots/chat-tree/bot-chat-tree'
import { parseExecutionHostId, type ExecutionHostId } from '#shared/execution-host/execution-host'
import type { FolderWorkspace } from '#shared/folder-workspaces/folder-workspace-types'
import { openBotAutomation } from '../../bots/automations/bot-automation-open'
import { useBotChatTree } from '../../bots/chat-tree/use-bot-chat-tree'
import { botChatTreeWorkerOpen } from '../../bots/chat-tree/BotChatTreeWorkerRow'
import { openBotSession } from '../../bots/chats/bot-session-open'
import { useBotNow, type BotNeedView } from '../../bots/needs-you/use-bot-now'
import { openBotFromSidebar, openBotHomePanelFromSidebar } from '../../bots/sidebar/rows/BotRow'
import { botActivityRowTitle } from '../../bots/work/bot-activity-row-title'
import { botWorkerRowOpener } from '../../bots/work/bot-worker-open'
import { sortWorkers, type DoomBot, type DoomItem, type DoomState } from './doom-day'
import { askLine, modelLine } from './doom-status-line'
import { useMachineNames } from './use-doom-threads'

const HOUR_MS = 60 * 60_000
const dayBefore = (now: number) => now - 24 * HOUR_MS

function workerState(worker: BotChatTreeWorker): DoomState {
  switch (worker.state) {
    case 'needs-you':
      return 'asks'
    case 'unreachable':
      return 'stalled'
    case 'asking-bot':
      return 'waiting'
    case 'running':
      return worker.waitsOnBackground || worker.idle ? 'waiting' : 'working'
    case 'failed':
      return 'stopped'
    case 'done':
      return 'quiet'
  }
}

function needPane(need: BotNeedView, bot: Bot): string | null {
  switch (need.kind) {
    case 'chat':
      return bot.chatSessionId ? chatPaneKey(bot.chatSessionId) : null
    case 'side-chat':
      return chatPaneKey(need.sessionId)
    case 'session':
      return need.row.kind === 'worker'
        ? need.row.paneKey
        : need.row.sessionId && chatPaneKey(need.row.sessionId)
    case 'connector':
    case 'access':
    case 'paired-ask':
      return null
  }
}

function needOpener(need: BotNeedView, bot: Bot): (() => void) | undefined {
  switch (need.kind) {
    case 'chat':
      return () => void openBotHomeTab(bot)
    case 'side-chat':
      return () => openBotSession(bot, need.sessionId)
    case 'session': {
      const { row } = need
      if (row.kind === 'worker') {
        const open = botWorkerRowOpener(row, botHostTarget(bot.hostId))
        return open ? () => void open() : undefined
      }
      const { sessionId } = row
      if (sessionId) {
        return () => openBotSession(bot, sessionId)
      }
      return row.kind === 'run'
        ? () => openBotAutomation(bot.hostId, row.automationId, row.runId)
        : undefined
    }
    case 'connector':
    case 'access':
    case 'paired-ask':
      return undefined
  }
}

function needTitle(need: BotNeedView, bot: Bot, t: Translate): string {
  switch (need.kind) {
    case 'side-chat':
      return need.title || t('bots.chats.untitled', 'New chat')
    case 'session':
      return botActivityRowTitle(need.row)
    case 'chat':
    case 'connector':
    case 'access':
    case 'paired-ask':
      return bot.name
  }
}

/** Reads one bot's asks and workers for the list above it. Draws nothing. */
export function DoomBotProbe({
  id,
  bot,
  home,
  onOpen,
  onRead
}: {
  id: string
  bot: Bot
  home: FolderWorkspace
  onOpen: () => void
  onRead: (id: string, read: DoomBot | null) => void
}): null {
  const t = useTranslate()
  const { ownNeeds } = useBotNow(bot)
  const { chats } = useBotChatTree(bot)
  const items = useListedBotItemsNeedingOwner(bot) ?? 0
  const workers = useMemo(
    () => chats.flatMap((chat) => [...chat.running, ...chat.finished]),
    [chats]
  )
  const panes = useMemo(
    () => [
      ...ownNeeds.map((need) => needPane(need, bot)),
      ...workers.map((worker) => worker.paneKey ?? null)
    ],
    [ownNeeds, workers, bot]
  )
  const entries = useAppStoreKey(
    'agentStatusByPaneKey',
    useShallow((all): (AgentStatusEntry | undefined)[] =>
      panes.map((pane) => (pane ? all.get(pane) : undefined))
    )
  )
  const hosts = useMemo(
    () => [
      ...new Set<ExecutionHostId>([
        bot.hostId,
        ...workers.map((worker) => parseExecutionHostId(worker.hostId)?.id ?? bot.hostId)
      ])
    ],
    [workers, bot.hostId]
  )
  const machine = useMachineNames(hosts, t('doom.sidebar.here', 'here'))
  // A bot's failed worker stays listed for a day.
  const since = useNowSnapshot(HOUR_MS, dayBefore, true)
  const read = useMemo((): DoomBot => {
    const needs: DoomItem[] = []
    let elsewhere = items
    ownNeeds.forEach((need, index) => {
      const open = needOpener(need, bot)
      if (!open) {
        elsewhere += 1
        return
      }
      const entry = entries[index]
      const tool = need.kind === 'session' && need.row.kind === 'worker' ? need.row.tool : undefined
      const hostId =
        need.kind === 'session' && need.row.kind === 'worker'
          ? (need.row.hostId ?? bot.hostId)
          : bot.hostId
      needs.push({
        key: `${id}/${need.key}`,
        pane: panes[index] ?? undefined,
        title: needTitle(need, bot, t),
        state: 'asks',
        line:
          askLine(entry) ??
          (tool
            ? t('doom.sidebar.allowTool', 'Allow {{tool}}?', {
                tool: tool.input ?? tool.name
              })
            : undefined),
        at: entry?.stateStartedAt ?? (need.kind === 'session' ? need.row.at : bot.updatedAt),
        machine: machine(hostId),
        model: modelLine(entry?.agentType ?? bot.agent, entry),
        bot,
        open
      })
    })
    if (elsewhere > 0) {
      needs.push({
        key: `${id}/panel`,
        title: bot.name,
        state: 'asks',
        line: t('doom.sidebar.inPanel', '{{count}} things to decide in its panel', {
          count: elsewhere,
          defaultValue_one: '{{count}} thing to decide in its panel'
        }),
        // It has no time of its own, so it follows the questions that do.
        at: Number.MAX_SAFE_INTEGER,
        machine: machine(bot.hostId),
        bot,
        open: () => openBotHomePanelFromSidebar(bot, onOpen)
      })
    }
    return {
      key: id,
      name: bot.name,
      home,
      bot,
      unread: home.isUnread === true,
      replying: chats.some(
        ({ live, waitsOnBackground }) => live === 'replying' && !waitsOnBackground
      ),
      needs,
      workers: sortWorkers(
        workers.flatMap((worker, index): DoomItem[] => {
          const state = workerState(worker)
          if (state === 'quiet' || (state === 'stopped' && (worker.settledAt ?? 0) < since)) {
            return []
          }
          const entry = entries[ownNeeds.length + index]
          return [
            {
              key: `${id}/${worker.key}`,
              pane: worker.paneKey,
              title: worker.title,
              state,
              line: state === 'asks' ? askLine(entry) : worker.summary,
              at: worker.settledAt ?? worker.startedAt,
              machine: machine(parseExecutionHostId(worker.hostId)?.id ?? bot.hostId),
              model: modelLine(worker.agent, entry),
              bot,
              open: botChatTreeWorkerOpen(bot, worker)
            }
          ]
        })
      ),
      open: () => void openBotFromSidebar(bot, onOpen)
    }
  }, [id, bot, home, ownNeeds, chats, workers, panes, entries, items, machine, since, onOpen, t])
  useLayoutEffect(() => onRead(id, read), [id, read, onRead])
  useLayoutEffect(() => () => onRead(id, null), [id, onRead])
  return null
}
