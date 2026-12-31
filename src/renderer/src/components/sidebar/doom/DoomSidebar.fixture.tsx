import { useRef } from 'react'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { defineFixture } from '@/component-fixtures/component-fixture'
import type { VirtualizedScrollAnchor } from '@/lib/list-interaction/virtualized-scrolling/useVirtualizedScrollAnchor'
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import Sidebar from '..'
import { UnifiedThreads } from '../threads/unified/sections'
import { seedDay, type DaySeed } from './doom-day.test-fixture'
import { chooseDoomSidebar } from './doom-sidebar-switch'

const BUSY: DaySeed = {
  front: 'Rename plans to tiers',
  threads: [
    { title: 'Dark mode for receipts', repo: 'shop', state: 'working', minutes: 2 },
    {
      title: 'Refunds for partial orders',
      repo: 'shop',
      host: 'studio-mac',
      state: 'asks',
      minutes: 14,
      says: 'Refund shipping too, or only the items?'
    },
    { title: 'Trim the welcome email', repo: 'site', state: 'new', minutes: 8 },
    {
      title: 'Why is the export slow on Mondays?',
      repo: 'shop',
      host: 'attic-linux',
      state: 'new',
      minutes: 31,
      agent: 'codex',
      model: 'gpt-6.3-astra'
    },
    {
      title: 'Upgrade the date library',
      repo: 'shop',
      host: 'attic-linux',
      state: 'waiting',
      minutes: 11
    },
    { title: 'Rename plans to tiers', repo: 'site', state: 'read', minutes: 55 },
    {
      title: 'Move search to the new index',
      repo: 'shop',
      host: 'studio-mac',
      state: 'failed',
      minutes: 6,
      says: 'The index build ran out of disk'
    },
    { title: 'Weekly numbers for the board', repo: 'site', state: 'read', minutes: 120 },
    {
      title: 'Compare map providers',
      repo: 'shop',
      host: 'studio-mac',
      state: 'read',
      minutes: 300
    },
    {
      title: 'Work out why last quarter\u2019s export takes nine minutes on older laptops',
      repo: 'shop',
      state: 'read',
      minutes: 1500
    }
  ],
  bots: [
    {
      id: 'harbor',
      name: 'Harbor',
      face: 'K2',
      workers: [
        {
          title: 'Sign the Windows build',
          state: 'needs-you',
          minutes: 4,
          host: 'studio-mac',
          says: 'Use the new certificate for this release?'
        },
        { title: 'Write the changelog', state: 'running', minutes: 9 },
        {
          title: 'Run the upgrade test',
          state: 'running',
          minutes: 12,
          host: 'attic-linux',
          agent: 'codex',
          model: 'gpt-6.3-astra'
        },
        {
          title: 'Check the Mac installer',
          state: 'running',
          minutes: 13,
          host: 'studio-mac',
          background: true
        },
        {
          title: 'Update the download page',
          state: 'unreachable',
          minutes: 38,
          host: 'attic-linux'
        },
        { title: 'Smoke test on Windows', state: 'failed', minutes: 18, host: 'den-windows' }
      ]
    },
    { id: 'juniper', name: 'Juniper', face: 'F1', unread: true },
    {
      id: 'atlas',
      name: 'Atlas',
      face: 'H1',
      workers: [{ title: 'Sort the support inbox', state: 'running', minutes: 3 }]
    }
  ],
  snoozed: [
    { title: 'Pick a new logo', wakesIn: 175 },
    { title: 'Renew the domain', wakesIn: 2600 }
  ],
  done: [
    'Fix the footer links',
    'Add gift cards to checkout',
    'Tidy the spacing tokens',
    'Speed up the image loader',
    'Translate the pricing page',
    'Remove the old banner',
    'Check the tax rounding'
  ]
}

function Shell({ height }: { height: number }): React.JSX.Element {
  const offset = useRef(0)
  const anchor = useRef<VirtualizedScrollAnchor>(null)
  const unified = useAppStoreKey(
    'settings',
    (settings) => settings?.experimentalUnifiedSidebar === true
  )
  return (
    <ConfirmationDialogProvider>
      {unified ? <UnifiedThreads /> : null}
      <div className="flex w-full overflow-hidden" style={{ height }}>
        <Sidebar worktreeScrollOffsetRef={offset} worktreeScrollAnchorRef={anchor} />
      </div>
    </ConfirmationDialogProvider>
  )
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function settled(frame: HTMLElement, ours: boolean): Promise<void> {
  for (let waited = 0; waited < 5000; waited += 50) {
    if (frame.querySelector(ours ? '[data-doom-target]' : '[data-worktree-id], [data-bot-id]')) {
      break
    }
    await pause(50)
  }
  await pause(400)
}

function scene(
  day: DaySeed,
  {
    ours = true,
    width = 280,
    height = 800,
    interact
  }: {
    ours?: boolean
    width?: number
    height?: number
    interact?: (frame: HTMLElement) => Promise<void> | void
  } = {}
) {
  return defineFixture({
    width: width + 32,
    setup: () => {
      chooseDoomSidebar(ours)
      seedDay(day)
      useAppStore.setState({ sidebarOpen: true, sidebarWidth: width })
    },
    interact: async (frame) => {
      await settled(frame, ours)
      await interact?.(frame)
    },
    render: () => <Shell height={height} />
  })
}

function need<T>(value: T | null | undefined, what: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Missing: ${what}`)
  }
  return value
}

async function until(what: string, check: () => boolean): Promise<void> {
  for (let waited = 0; waited < 2500; waited += 50) {
    if (check()) {
      return
    }
    await pause(50)
  }
  throw new Error(`Never happened: ${what}`)
}

const section = (frame: HTMLElement, name: string) =>
  frame.querySelector(`section[aria-label="${name}"]`)
const target = (within: ParentNode | null, title: string) =>
  within?.querySelector<HTMLElement>(`[data-doom-target][aria-label^="${title}"]`)
const press = (key: string, extra: KeyboardEventInit = {}) =>
  document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...extra })
  )
const unfold = async (frame: HTMLElement, name: string) => {
  need(target(section(frame, name), name), `${name} heading`).click()
  await pause(50)
}

const REPEATED = Array.from({ length: 4 }, (_, round) =>
  BUSY.threads.map((thread) =>
    round ? { ...thread, title: `${thread.title} ${round + 1}` } : thread
  )
).flat()
const threadsOnly = (threads: DaySeed['threads'], extra: Partial<DaySeed> = {}): DaySeed => ({
  front: BUSY.front,
  threads,
  ...extra
})
const STATES: DaySeed['threads'] = [
  { title: 'Fix the flaky upload test', repo: 'shop', state: 'silent', minutes: 47 },
  ...BUSY.threads.slice(0, 7)
]
const LONG_NAMES: DaySeed = threadsOnly([
  {
    title: 'Settle the numbers with accounting before the month closes',
    repo: 'long',
    host: 'conference-room-display',
    state: 'asks',
    minutes: 14
  },
  { title: 'Rename plans to tiers', repo: 'long', state: 'read', minutes: 55 },
  { title: 'Why?', repo: 'shop', host: 'conference-room-display', state: 'new', minutes: 700 }
])

export const busy = scene(BUSY)
export const busyInOrca = scene(BUSY, { ours: false })
export const nothing = scene({ threads: [] })
export const rows = scene(threadsOnly(BUSY.threads), { height: 520 })
export const rowsNarrow = scene(threadsOnly(BUSY.threads), { width: 220, height: 520 })
export const rowsWide = scene(threadsOnly(BUSY.threads), { width: 360, height: 520 })
export const everyStatus = scene(threadsOnly(STATES), { height: 420 })
export const longNames = scene(LONG_NAMES, { height: 240 })
export const longNamesNarrow = scene(LONG_NAMES, { width: 220, height: 240 })
export const forty = scene({ ...BUSY, threads: REPEATED }, { height: 1000 })
export const fortyWhole = scene(threadsOnly(REPEATED), { height: 1720 })
export const narrow = scene(BUSY, { width: 220 })
export const botWithSix = scene(BUSY, {
  interact: async (frame) => {
    const row = need(target(frame, 'Harbor'), 'the bot').closest('[data-doom-row]')
    need(row?.querySelector<HTMLElement>('[data-doom-fold]'), 'its fold').click()
    await until('its six workers show', () => !!target(frame, 'Smoke test on Windows'))
    const asks = [...frame.querySelectorAll('[aria-label^="Sign the Windows build"]')]
    if (asks.length !== 1) {
      throw new Error(`The asking worker shows ${asks.length} times, not once in its bot`)
    }
  }
})

const inRoom = (state: 'waiting' | 'working', title: string) =>
  scene(
    { ...BUSY, threads: [], room: { name: 'Launch crew', members: ['harbor', 'juniper'], state } },
    {
      interact: (frame) =>
        until(title, () =>
          state === 'waiting'
            ? !!target(section(frame, 'Bots'), 'Launch crew')
                ?.closest('[data-doom-row]')
                ?.querySelector('[data-doom-asks]')
            : !!target(section(frame, 'Bots'), 'Launch crew')
                ?.closest('[data-doom-row]')
                ?.querySelector('[data-doom-running]')
        )
    }
  )
export const roomAsks = inRoom('waiting', 'a question in a group room marks its row')
export const roomReplies = inRoom('working', 'a group room shows it is answering')

/** Settles by button and takes it back with the undo key; Orca's own saved history does both. */
export const settleAndUndo = scene(BUSY, {
  interact: async (frame) => {
    const title = 'Weekly numbers for the board'
    const row = need(target(section(frame, 'Threads'), title), title).closest('[data-doom-row]')
    need(row?.querySelector<HTMLElement>('[data-doom-settle] button'), 'Settle').click()
    await until('it leaves Threads', () => !target(section(frame, 'Threads'), title))
    await unfold(frame, 'Settled')
    await until('it is in Settled', () => !!target(section(frame, 'Settled'), title))
    press('z', { ctrlKey: true })
    await until('it is back in Threads', () => !!target(section(frame, 'Threads'), title))
  }
})

/** Keys alone: walk to a thread, settle it, undo, then snooze it and undo. */
export const keysOnly = scene(BUSY, {
  interact: async (frame) => {
    const title = 'Weekly numbers for the board'
    need(frame.querySelector<HTMLElement>('[data-doom-target][tabindex="0"]'), 'a tab stop').focus()
    press('Home')
    for (
      let step = 0;
      step < 40 && !document.activeElement?.ariaLabel?.startsWith(title);
      step += 1
    ) {
      press('j')
    }
    if (document.activeElement !== target(section(frame, 'Threads'), title)) {
      throw new Error(`J never reached it; focus is on ${document.activeElement?.ariaLabel}`)
    }
    press('e')
    await until('E settles it', () => !target(section(frame, 'Threads'), title))
    await until(
      'focus stays in the list',
      () => !!document.activeElement?.closest('[data-doom-sidebar]')
    )
    press('z')
    await until('Z brings it back', () => !!target(section(frame, 'Threads'), title))
    await pause(400)
    need(target(section(frame, 'Threads'), title), 'the thread, still there once its close has run')
    need(target(section(frame, 'Threads'), title), title).focus()
    press('s')
    await until('S opens the snooze menu', () => !!document.querySelector('[role="menuitem"]'))
    need(document.querySelector<HTMLElement>('[role="menuitem"]'), 'a snooze time').click()
    await until('it is snoozed', () => !target(section(frame, 'Threads'), title))
    await unfold(frame, 'Snoozed')
    await until('it is in Snoozed', () => !!target(section(frame, 'Snoozed'), title))
    await until(
      'undo is offered',
      () => !!frame.querySelector('footer')?.textContent?.includes('Snoozed')
    )
    press('z', { ctrlKey: true })
    await until('undo wakes it', () => !!target(section(frame, 'Threads'), title))
  }
})
