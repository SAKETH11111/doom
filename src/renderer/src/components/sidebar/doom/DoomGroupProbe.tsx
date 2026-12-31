import { useLayoutEffect, useMemo, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { createAgentStatusEpochSelector } from '@/lib/agent-status/evidence/agent-status-epoch-selector'
import { openBotGroup } from '@/lib/bot-group-catalog'
import { useNow } from '@/lib/window-activity/use-now'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import type { AppState } from '@/store/types'
import type { Bot } from '#shared/bot-types'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import { botGroupStatus } from '#shared/bots/groups/bot-group-status'
import type { FolderWorkspace } from '#shared/folder-workspaces/folder-workspace-types'
import { useFolderAttention, type BotAskPanes } from '../../bots/folders/bot-folder-attention'
import { useGroupItemCount } from '../../bots/sidebar/rows/use-group-item-count'
import type { DoomBot } from './doom-day'

const NO_ASKS: BotAskPanes = new Map()

const createStatusSelector = () =>
  createAgentStatusEpochSelector(
    (state: Pick<AppState, 'agentStatusByPaneKey' | 'agentStatusEpoch'>, group: BotGroup) =>
      botGroupStatus(group, state.agentStatusByPaneKey, Date.now())
  )

/** Reads one group room for the list above it, with the counts Orca's own row uses. Draws nothing. */
export function DoomGroupProbe({
  id,
  group,
  home,
  members,
  onOpen,
  onRead
}: {
  id: string
  group: BotGroup
  home: FolderWorkspace
  members: readonly Bot[]
  onOpen: () => void
  onRead: (id: string, read: DoomBot | null) => void
}): null {
  const t = useTranslate()
  const now = useNow(60_000)
  const [selectStatus] = useState(createStatusSelector)
  const status = useAppStoreFields(['agentStatusByPaneKey', 'agentStatusEpoch'], (state) =>
    selectStatus(state, group)
  )
  const entry = useMemo(() => [{ id, kind: 'group' as const, group, home }], [id, group, home])
  const { count: asks } = useFolderAttention(entry, NO_ASKS)
  const count = asks + useGroupItemCount(group, members, now)
  const read = useMemo((): DoomBot => {
    const open = () => void openBotGroup(group).then(onOpen)
    return {
      key: id,
      name: group.name,
      home,
      group: { group, members },
      unread: home.isUnread === true,
      replying: status === 'working',
      needs:
        count > 0
          ? [
              {
                key: `${id}/room`,
                title: group.name,
                state: 'asks',
                line: t('doom.sidebar.inRoom', '{{count}} questions in this group', {
                  count,
                  defaultValue_one: '{{count}} question in this group'
                }),
                // Orca gives a room's count no time, so it follows the questions that have one.
                at: Number.MAX_SAFE_INTEGER,
                open
              }
            ]
          : [],
      workers: [],
      open
    }
  }, [id, group, home, members, status, count, onOpen, t])
  useLayoutEffect(() => onRead(id, read), [id, read, onRead])
  useLayoutEffect(() => () => onRead(id, null), [id, onRead])
  return null
}
