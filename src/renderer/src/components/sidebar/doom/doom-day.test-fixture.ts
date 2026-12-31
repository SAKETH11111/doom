// A made-up busy day as raw app state, so Orca's sidebar and ours draw the same facts through the same pipeline.
import { stubBots } from '@/component-fixtures/fixture-bots'
import { subscribeThroughCall } from '@/component-fixtures/fixture-runtime-subscribe'
import { publishBots } from '@/lib/bot-catalog-snapshot'
import { publishBotGroups } from '@/lib/bot-group-catalog-snapshot'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { chatPaneKey } from '#shared/agent-session/view/chat-pane-address'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { mascotAvatar, type BotMascotId } from '#shared/bot-avatar'
import type { Bot } from '#shared/bot-types'
import type { BotGroup } from '#shared/bots/groups/bot-group'
import type { BotChatTreeWorker } from '#shared/bots/chat-tree/bot-chat-tree'
import type { BotActivity, BotWorkerRow } from '#shared/bots/work/bot-activity-model'
import { makeTestBot } from '#shared/bots/core/bot.test-fixture'
import { getDefaultSettings } from '#shared/orca-profiles/constants'
import type { Repo } from '#shared/repository/repo-types'
import type { Tab } from '#shared/workspace-layout/tab-groups/tab-types'
import type { TerminalTab } from '#shared/workspace-layout/terminal-tab-types'
import type { Worktree } from '#shared/worktree/types'
import {
  folderWorkspaceKey,
  worktreeWorkspaceKey
} from '#shared/workspace/identity/workspace-scope'
import { saveChanges, type SavedThread } from '../threads/thread-record'
import { settledThreadKey } from '../threads/thread-keys'
import { chat } from '../../bots/sidebar/rows/bot-sidebar-entry-fixture'

const MIN = 60_000
const FAULT = 'server_error'

type Seed = {
  title: string
  state: 'asks' | 'failed' | 'working' | 'waiting' | 'silent' | 'new' | 'read'
  /** Another computer it runs on. */
  host?: string
  minutes: number
  repo?: string
  says?: string
  agent?: string
  model?: string
}

type WorkerSeed = {
  title: string
  state: BotChatTreeWorker['state']
  minutes: number
  host?: string
  says?: string
  background?: true
  agent?: string
  model?: string
}

type BotSeed = {
  id: string
  name: string
  face: BotMascotId
  unread?: boolean
  workers?: WorkerSeed[]
}

export type DaySeed = {
  threads: Seed[]
  bots?: BotSeed[]
  /** A group room whose first member asks or answers. */
  room?: { name: string; members: string[]; state: 'waiting' | 'working' }
  snoozed?: { title: string; wakesIn: number }[]
  done?: string[]
  front?: string
}

const REPOS: Repo[] = [
  {
    id: 'long',
    path: '/work/long',
    displayName: 'lantern-internal-reporting',
    badgeColor: '#737373',
    addedAt: 0
  },
  {
    id: 'shop',
    path: '/work/shop',
    displayName: 'lantern-shop',
    badgeColor: '#2563eb',
    addedAt: 0
  },
  { id: 'site', path: '/work/site', displayName: 'lantern-site', badgeColor: '#16a34a', addedAt: 0 }
]
const HOSTS = ['conference-room-display', 'studio-mac', 'attic-linux', 'den-windows']

const slug = (title: string) =>
  title
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .replaceAll(/^-|-$/g, '')
const leaf = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`

const question = (text: string) =>
  JSON.stringify({
    questions: [
      { question: text, header: 'Choice', options: ['Yes', 'No'].map((label) => ({ label })) }
    ]
  })

function statusOf(
  seed: Seed,
  paneKey: string,
  worktreeId: string,
  now: number,
  sentAt = now - seed.minutes * MIN
): AgentStatusEntry {
  const at = now - seed.minutes * MIN
  const base = {
    paneKey,
    worktreeId,
    agentType: seed.agent ?? 'claude',
    model: seed.model ?? 'claude-opus-5-6',
    prompt: seed.title,
    stateHistory: [],
    stateStartedAt: at,
    turnStartedAt: sentAt,
    updatedAt: seed.state === 'working' ? now : at
  }
  switch (seed.state) {
    case 'asks':
      return {
        ...base,
        state: 'waiting',
        updatedAt: now,
        toolName: 'AskUserQuestion',
        interactivePrompt: question(seed.says ?? 'Which one?')
      }
    case 'failed':
      return {
        ...base,
        state: 'done',
        mainAgent: {
          state: 'done',
          outcome: 'failure',
          stateStartedAt: at,
          failure: { error: FAULT, message: seed.says }
        }
      }
    case 'working':
    case 'silent':
      return { ...base, state: 'working' }
    case 'waiting':
      return { ...base, state: 'working', workingMode: 'monitoring', updatedAt: now }
    case 'new':
    case 'read':
      return { ...base, state: 'done', lastAssistantMessage: seed.says ?? 'Done.' }
  }
}

function savedClosed(
  title: string,
  worktree: Worktree,
  at: number,
  extra: Partial<SavedThread>
): SavedThread {
  const row = {
    host: 'local' as const,
    workspace: worktree.id,
    agent: 'claude',
    chat: null,
    provider: `session-${slug(title)}`,
    pane: `gone-${slug(title)}`
  }
  return { ...row, key: settledThreadKey(row), title, at, turn: at, ...extra }
}

let runs = 0

// oxlint-disable-next-line max-lines-per-function -- one made-up day, written in the order the app loads it.
export function seedDay({
  threads,
  bots = [],
  room,
  snoozed = [],
  done = [],
  front
}: DaySeed): void {
  const now = Date.now()
  runs += 1
  const profile = `doom-day-${now}-${runs}`
  const worktrees: Worktree[] = []
  const tabsByWorktree: Record<string, TerminalTab[]> = {}
  const unifiedTabsByWorktree: Record<string, Tab[]> = {}
  const groupsByWorktree: Record<
    string,
    { id: string; worktreeId: string; activeTabId: string; tabOrder: string[] }[]
  > = {}
  const layouts: Record<string, { root: null; activeLeafId: string; expandedLeafId: null }> = {}
  const ptys: Record<string, string[]> = {}
  const statuses: AgentStatusEntry[] = []
  const acknowledged: Record<string, number> = {}
  const unreadPanes: Record<string, 'agent-completion'> = {}
  let frontWorktree: string | null = null
  threads.forEach((seed, index) => {
    const name = slug(seed.title)
    const repoId = seed.repo ?? (index % 3 === 2 ? 'site' : 'shop')
    const at = now - seed.minutes * MIN
    const worktree = makeWorktree({
      id: `${repoId}::/work/${name}`,
      repoId,
      path: `/work/${name}`,
      displayName: name,
      branch: `refs/heads/${name}`,
      lastActivityAt: at,
      ...(seed.host ? { hostId: `runtime:${seed.host}` as const } : {})
    })
    worktrees.push(worktree)
    const tabId = `tab-${name}`
    const paneKey = `${tabId}:${leaf(index)}`
    // Written to in the order given, whatever each has done since.
    const created = now - (60 + index * 10) * MIN
    tabsByWorktree[worktree.id] = [
      {
        id: tabId,
        ptyId: `pty-${tabId}`,
        worktreeId: worktree.id,
        title: seed.title,
        customTitle: seed.title,
        color: null,
        sortOrder: 0,
        createdAt: created
      }
    ]
    unifiedTabsByWorktree[worktree.id] = [
      {
        id: tabId,
        entityId: tabId,
        groupId: `group-${name}`,
        worktreeId: worktree.id,
        contentType: 'terminal',
        label: seed.title,
        customLabel: seed.title,
        color: null,
        sortOrder: 0,
        createdAt: created
      }
    ]
    groupsByWorktree[worktree.id] = [
      { id: `group-${name}`, worktreeId: worktree.id, activeTabId: tabId, tabOrder: [tabId] }
    ]
    layouts[tabId] = { root: null, activeLeafId: leaf(index), expandedLeafId: null }
    ptys[tabId] = [`pty-${tabId}`]
    statuses.push(statusOf(seed, paneKey, worktree.id, now, created))
    if (seed.state === 'new' || seed.state === 'failed') {
      unreadPanes[paneKey] = 'agent-completion'
    } else {
      acknowledged[paneKey] = now
    }
    if (seed.title === front) {
      frontWorktree = worktree.id
    }
  })

  const catalog: Bot[] = bots.map(({ id, name, face }, index) =>
    makeTestBot({
      id,
      name,
      agent: 'claude',
      avatar: mascotAvatar(face),
      folder: id,
      folderWorkspaceId: `fw-${id}`,
      chatSessionId: `chat-${id}`,
      sidebarOrder: index
    })
  )
  const trees: Record<string, unknown> = {}
  const activities: Record<string, BotActivity> = {}
  const lineage: Record<string, unknown> = {}
  for (const { id, workers = [] } of bots) {
    const rows = workers.map((worker): BotChatTreeWorker => {
      const name = slug(worker.title)
      const hostId = worker.host ? (`runtime:${worker.host}` as const) : undefined
      const worktreeId = `shop::/work/${name}`
      const paneKey = `worker-${name}:${leaf(500)}`
      const startedAt = now - worker.minutes * MIN
      worktrees.push(
        makeWorktree({
          id: worktreeId,
          repoId: 'shop',
          path: `/work/${name}`,
          displayName: worker.title,
          branch: `refs/heads/${name}`,
          lastActivityAt: startedAt,
          ...(hostId ? { hostId } : {})
        })
      )
      const childKey = worktreeWorkspaceKey(worktreeId)
      lineage[childKey] = {
        childWorkspaceKey: childKey,
        parentWorkspaceKey: folderWorkspaceKey(`fw-${id}`),
        origin: 'orchestration',
        capture: { source: 'orchestration-context', confidence: 'explicit' },
        createdAt: 1
      }
      if (worker.state === 'running' || worker.state === 'needs-you') {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the sidebars read only these dispatch fields.
        statuses.push({
          ...statusOf(
            {
              title: worker.title,
              minutes: worker.minutes,
              state: worker.state === 'running' ? 'working' : 'asks',
              says: worker.says,
              agent: worker.agent,
              model: worker.model
            },
            paneKey,
            worktreeId,
            now
          ),
          orchestration: { dispatchId: `dispatch-${name}`, taskId: `task-${name}` }
        } as AgentStatusEntry)
      }
      return {
        key: name,
        title: worker.title,
        state: worker.state,
        startedAt,
        worktreeId,
        paneKey,
        dispatchId: `dispatch-${name}`,
        agent: worker.agent ?? 'claude',
        host: hostId ? 'remote' : 'local',
        ...(hostId ? { hostId } : {}),
        ...(worker.background ? { waitsOnBackground: true as const } : {}),
        ...(worker.state === 'failed' ? { settledAt: startedAt } : {})
      }
    })
    const open = rows.filter(({ state }) => state !== 'failed' && state !== 'done')
    trees[id] = {
      chats: [
        chat('home', 'Home Chat', 'home', {
          running: open,
          finished: rows.filter((row) => !open.includes(row))
        })
      ],
      workspaceChats: Object.fromEntries(rows.map((row) => [row.worktreeId, 'home']))
    }
    activities[id] = {
      workers: open.map((row): BotWorkerRow => ({
        kind: 'worker',
        key: row.key,
        dispatchId: row.dispatchId ?? '',
        title: row.title,
        dot: row.state === 'needs-you' ? 'waiting' : 'working',
        origin: { kind: 'chat' },
        paneKey: row.paneKey ?? null,
        workspaceId: row.worktreeId ?? null,
        at: row.startedAt,
        worker: null
      })),
      inProgress: [],
      completed: [],
      automations: [],
      waits: []
    }
  }
  const chats = bots.map(({ id, unread }) => ({
    paneKey: chatPaneKey(`chat-${id}`),
    worktreeId: folderWorkspaceKey(`fw-${id}`),
    agentType: 'claude',
    prompt: '',
    state: 'done' as const,
    updatedAt: now - (unread ? 5 : 90) * MIN,
    stateStartedAt: now - (unread ? 5 : 90) * MIN,
    stateHistory: [],
    lastAssistantMessage: unread ? 'The morning summary is ready' : 'All set for now'
  }))

  const groups: BotGroup[] = room
    ? [
        {
          id: 'room',
          name: room.name,
          hostId: 'local',
          revision: 1,
          folder: 'room',
          folderWorkspaceId: 'fw-room',
          createdAt: 1,
          members: room.members.map((botId) => ({ botId, sessionId: `room-${botId}` })),
          replyMode: { kind: 'all' }
        }
      ]
    : []
  if (room) {
    statuses.push({
      ...statusOf(
        { title: room.name, state: room.state === 'waiting' ? 'asks' : 'working', minutes: 5 },
        chatPaneKey(`room-${room.members[0]}`),
        folderWorkspaceKey('fw-room'),
        now
      )
    })
  }
  Reflect.set(window.api.runtime, 'subscribe', subscribeThroughCall)
  Reflect.set(window.api, 'hostedReview', { forBranch: async () => null })
  const botOf = (params: unknown): string => {
    const asked: unknown =
      typeof params === 'object' && params ? Reflect.get(params, 'botId') : null
    return typeof asked === 'string' ? asked : ''
  }
  stubBots(catalog, undefined, {
    results: {
      'bots.groups.list': { groups },
      'bots.chats.own': { chats: {}, othersWork: {} },
      'bots.items.owner.list': { items: [] },
      'pairedServerAsks.list': { cards: [] }
    },
    handlers: {
      'bots.chatTree': (params) => trees[botOf(params)] ?? { chats: [], workspaceChats: {} },
      'bots.activity': (params) => ({ activity: activities[botOf(params)] })
    }
  })
  publishBots(catalog)
  publishBotGroups(groups)

  const old = worktrees[0] ?? makeWorktree({ id: 'shop::/work/old', repoId: 'shop' })
  if (!worktrees.length) {
    worktrees.push(old)
  }
  void saveChanges(
    profile,
    [
      ...snoozed.map(({ title, wakesIn }, index) =>
        savedClosed(title, old, now - (600 + index) * MIN, {
          snoozedUntil: now + wakesIn * MIN,
          snoozeChangedAt: now - 60 * MIN
        })
      ),
      ...done.map((title, index) =>
        savedClosed(title, old, now - (1500 + index * 40) * MIN, {
          done: true,
          completionAt: now - (1400 + index * 40) * MIN
        })
      )
    ],
    []
  )

  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: a seed fills only what the sidebars read.
  useAppStore.setState({
    activeOrcaProfileId: profile,
    workspaceSessionReady: true,
    persistedUIReady: true,
    onboardingSettled: true,
    activeView: 'terminal',
    repos: REPOS,
    worktreesByRepo: {
      shop: worktrees.filter(({ repoId }) => repoId === 'shop'),
      long: worktrees.filter(({ repoId }) => repoId === 'long'),
      site: worktrees.filter(({ repoId }) => repoId === 'site')
    },
    folderWorkspaces: [
      ...bots,
      ...(room ? [{ id: 'room', name: room.name, unread: false }] : [])
    ].map(({ id, name, unread }) =>
      makeFolderWorkspace({
        id: `fw-${id}`,
        projectGroupId: 'bots',
        name,
        folderPath: `/home/me/bots/${id}`,
        isUnread: unread === true
      })
    ),
    runtimeEnvironments: HOSTS.map((name) => ({
      id: name,
      name,
      createdAt: 1,
      updatedAt: 1,
      lastUsedAt: null,
      runtimeId: name,
      endpoints: [],
      preferredEndpointId: ''
    })),
    workspaceLineageByChildKey: lineage,
    tabsByWorktree,
    unifiedTabsByWorktree,
    groupsByWorktree,
    activeGroupIdByWorktree: Object.fromEntries(
      Object.entries(groupsByWorktree).map(([id, [group]]) => [id, group.id])
    ),
    terminalLayoutsByTabId: layouts,
    ptyIdsByTabId: ptys,
    agentStatusByPaneKey: acceptedAgentStatuses(
      [...statuses, ...chats].map((entry) => [entry.paneKey, entry])
    ),
    acknowledgedAgentsByPaneKey: acknowledged,
    unreadAgentCompletionPanes: unreadPanes,
    activeWorktreeId: frontWorktree,
    activeWorkspaceKey: frontWorktree && worktreeWorkspaceKey(frontWorktree),
    settings: { ...getDefaultSettings('/home/me'), machineName: 'birch-mbp' }
  } as unknown as Partial<ReturnType<typeof useAppStore.getState>>)
}
