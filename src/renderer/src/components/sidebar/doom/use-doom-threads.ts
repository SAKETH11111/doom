import { useMemo, useState } from 'react'
import { useShallow } from '@/store/shallow'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import {
  EXECUTION_HOST_LABEL_FIELDS,
  selectExecutionHostDisplayLabel
} from '@/runtime/hosts/display/execution-host-display-label'
import { useThisComputerName } from '@/components/machine-identity/use-published-machine-name'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import {
  getWorktreeExecutionHostId,
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'
import { isRepoHiddenFromProjects } from '#shared/project/catalog/hidden-projects'
import { createAwakeSelector, createSnoozeScope } from '../threads/snooze/closed-snoozes'
import type { SidebarThread } from '../threads/thread-record'
import { sidebarWorkspaceName } from '../workspace-card/identity/worktree-card-title-display'
import { threadMark, type ThreadMark } from '../threads/unified/thread-mark'
import { threadSortTime } from '../threads/unified/thread-sort'
import { threadRowTitle } from '../threads/unified/thread-list-title'
import {
  currentThread,
  useUnifiedThreads,
  type UnifiedThreads
} from '../threads/unified/unified-threads-store'
import { useFrontThreadKey } from '../threads/use-front-thread-key'
import type { DoomDay, DoomItem, DoomState } from './doom-day'
import { askLine, failLine, modelLine } from './doom-status-line'

function threadState(mark: ThreadMark | undefined, seen: boolean): DoomState {
  switch (mark) {
    case 'waiting':
    case 'blocked':
    case 'permission':
      return 'asks'
    case 'failed':
      return seen ? 'stopped' : 'failed'
    case 'limited':
      return 'limited'
    case 'working':
      return 'working'
    case 'monitoring':
      return 'waiting'
    case 'unverifiable':
    case 'unconfirmed':
      return 'stalled'
    case 'done':
    case 'unread':
    case 'woke':
      return mark
    case 'interrupted':
    case 'idle':
    case undefined:
      return 'quiet'
  }
}

const hostOf = ({ worktree, repo }: SidebarThread) =>
  getWorktreeExecutionHostId(worktree, repo ?? undefined)

/** The computers by name, with `here` for this one. */
export function useMachineNames(
  hosts: readonly ExecutionHostId[],
  here: string
): (host: ExecutionHostId) => string {
  const labels = useAppStoreFields(
    EXECUTION_HOST_LABEL_FIELDS,
    useShallow((state) => hosts.map((host) => selectExecutionHostDisplayLabel(state, host)))
  )
  return useMemo(() => {
    const names = new Map(hosts.map((host, index) => [host, labels[index]]))
    return (host) => (host === LOCAL_EXECUTION_HOST_ID ? here : (names.get(host) ?? host))
  }, [hosts, labels, here])
}

type Context = {
  t: Translate
  frontKey: string | undefined
  machine: (host: ExecutionHostId) => string
  sent: (thread: SidebarThread) => number
}

/** A thread put aside: it reads nothing live, so status updates leave its row alone. */
function atRest(thread: SidebarThread, { t, machine, sent }: Context): DoomItem {
  const { paneKey, worktree } = thread
  const entry = thread.currentAgentEntry ?? thread.paneEntry ?? thread.latestEvent?.entry
  return {
    key: paneKey,
    pane: paneKey,
    title: threadRowTitle(thread, sidebarWorkspaceName(worktree, t).trim(), t),
    state: 'quiet',
    at: thread.latestTimestamp,
    sent: sent(thread),
    project: thread.repo?.displayName,
    machine: machine(hostOf(thread)),
    model: modelLine(thread.agentType, entry),
    thread
  }
}

function describe(state: UnifiedThreads, row: SidebarThread, context: Context): DoomItem {
  const { t, frontKey } = context
  const thread = currentThread(state, row)
  const { paneKey } = thread
  const woke = state.records.get(paneKey)?.wokeAt !== undefined
  // The one in front keeps its place until the user leaves it.
  const doing = threadState(
    threadMark(thread) ?? (woke ? 'woke' : undefined),
    !thread.unread && paneKey !== frontKey
  )
  const asking = thread.waitingWorkers?.[0] ?? thread
  const entry = asking.currentAgentEntry ?? asking.paneEntry ?? asking.latestEvent?.entry
  return {
    ...atRest(thread, context),
    state: doing,
    line:
      doing === 'asks'
        ? askLine(entry)
        : doing === 'failed' || doing === 'limited'
          ? failLine(entry, t)
          : undefined,
    at: asking.latestTimestamp,
    model: modelLine(thread.agentType, entry)
  }
}

const listed = ({ repo }: SidebarThread) => !isRepoHiddenFromProjects(repo)
const asIs = (row: SidebarThread) => row

/** Orca's threads, as Doom's sidebar says them. */
export function useDoomThreads(): Pick<DoomDay, 'threads' | 'settled' | 'snoozed'> & {
  frontKey: string | undefined
} {
  const t = useTranslate()
  const state = useUnifiedThreads()
  const { threads, archived } = state
  const [selectAwake] = useState(createAwakeSelector)
  const [scopeSnoozes] = useState(() => createSnoozeScope(asIs, listed))
  const awake = selectAwake(state)
  const snoozed = scopeSnoozes(state.closedSnoozes, state.snoozed).rows()
  const open = useMemo(() => [...threads, ...awake].filter(listed), [threads, awake])
  const hosts = useShallow((ids: ExecutionHostId[]) => ids)(
    useMemo(() => [...new Set([...open, ...snoozed].map(hostOf))].sort(), [open, snoozed])
  )
  const here = useThisComputerName() ?? t('doom.sidebar.here', 'here')
  const machine = useMachineNames(hosts, here)
  const frontKey = useFrontThreadKey(true, (tabId) =>
    open.some((row) => row.paneKey === `launch-${tabId}`) ? `launch-${tabId}` : undefined
  )
  const { records } = state
  const context = useMemo(
    () => ({ t, frontKey, machine, sent: threadSortTime('repo', records) }),
    [t, frontKey, machine, records]
  )
  const settled = useMemo(
    () => archived.filter(listed).map((row) => atRest(row, context)),
    [archived, context]
  )
  return {
    threads: open.map((row) => describe(state, row, context)),
    snoozed: snoozed.map((row) => ({
      item: atRest(row, context),
      until: (state.records.get(row.paneKey) ?? row.saved)?.snoozedUntil ?? 0
    })),
    settled,
    frontKey
  }
}
