import { Fragment, useState, type ReactNode } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import type { DoomBot, DoomDay, DoomItem } from './doom-day'
import { DOOM_ORDER, DOOM_ROWS, type DoomSection } from './doom-layout'
import { DoomRowFrame } from './DoomRow'
import { useDoomKeys } from './use-doom-keys'
import './doom-sidebar.css'

const BOTS_SHOWN = 6
const SETTLED_STEP = 20

type DoomFold = DoomSection | `bot:${string}`
export type DoomRowKind = 'open' | 'snoozed' | 'settled'

export type DoomRowParts = {
  /** Buttons in place of the row's end on hover and focus. */
  actions?: (item: DoomItem, kind: DoomRowKind) => ReactNode
  /** Adds the row's menu and hover card. */
  wrap?: (item: DoomItem, kind: DoomRowKind, row: React.JSX.Element) => React.JSX.Element
  wrapBot?: (bot: DoomBot, row: React.JSX.Element) => React.JSX.Element
}

const bareRow: NonNullable<DoomRowParts['wrap']> = (_item, _kind, row) => row
const bareBot: NonNullable<DoomRowParts['wrapBot']> = (_bot, row) => row

export function DoomSidebarView({
  day,
  currentKey,
  tools,
  notices,
  onLeave,
  actions,
  wrap = bareRow,
  wrapBot = bareBot
}: DoomRowParts & {
  day: DoomDay
  currentKey?: string
  /** Search and New, at the header's end. */
  tools?: ReactNode
  notices?: ReactNode
  /** Escape gives the keys back to the work. */
  onLeave?: (list: HTMLElement) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState<ReadonlySet<DoomFold>>(() => new Set())
  const [settledShown, setSettledShown] = useState(SETTLED_STEP)
  const keys = useDoomKeys(currentKey, onLeave)
  const toggle = (shelf: DoomFold) =>
    setOpen((previous) => {
      const next = new Set(previous)
      if (!next.delete(shelf)) {
        next.add(shelf)
      }
      return next
    })
  const { thread: Thread, worker: Worker, bot: BotRow } = DOOM_ROWS
  const isCurrent = (item: DoomItem) => item.key === currentKey
  const threadRow = (item: DoomItem, kind: DoomRowKind = 'open', wakes?: number) => (
    <Fragment key={item.key}>
      {wrap(
        item,
        kind,
        <Thread
          item={item}
          current={isCurrent(item)}
          wakes={wakes}
          actions={actions?.(item, kind)}
        />
      )}
    </Fragment>
  )
  const bots = open.has('bots') ? day.bots : day.bots.slice(0, BOTS_SHOWN)
  const sections: Record<DoomSection, () => ReactNode> = {
    bots: () =>
      day.bots.length > 0 ? (
        <Section title={t('doom.sidebar.bots', 'Bots')}>
          {bots.map((bot) => (
            <div key={bot.key}>
              {wrapBot(
                bot,
                <BotRow
                  bot={bot}
                  current={bot.key === currentKey}
                  open={open.has(`bot:${bot.key}`)}
                  onToggle={() => toggle(`bot:${bot.key}`)}
                />
              )}
              {open.has(`bot:${bot.key}`)
                ? bot.workers.map((item) => (
                    <Fragment key={item.key}>
                      {wrap(item, 'open', <Worker item={item} current={isCurrent(item)} />)}
                    </Fragment>
                  ))
                : null}
            </div>
          ))}
          <More
            id="bots"
            hidden={day.bots.length - bots.length}
            open={open.has('bots')}
            onToggle={toggle}
          />
        </Section>
      ) : null,
    threads: () => (
      <Section title={t('doom.sidebar.threads', 'Threads')}>
        {day.threads.length > 0 ? (
          day.threads.map((item) => threadRow(item))
        ) : (
          <p className="px-2 text-2xs leading-4 text-(--doom-ink-3)">
            {t('doom.sidebar.noThreads', 'No threads yet')}
          </p>
        )}
      </Section>
    ),
    settled: () => (
      <Shelf
        id="settled"
        title={t('doom.sidebar.settled', 'Settled')}
        count={day.settled.length}
        open={open.has('settled')}
        onToggle={toggle}
      >
        {day.settled.slice(0, settledShown).map((item) => threadRow(item, 'settled'))}
        {day.settled.length > settledShown ? (
          <MoreRow
            id="settled"
            label={t('doom.sidebar.older', 'Older')}
            onOpen={() => setSettledShown((shown) => shown + SETTLED_STEP)}
          />
        ) : null}
      </Shelf>
    ),
    snoozed: () => (
      <Shelf
        id="snoozed"
        title={t('doom.sidebar.snoozed', 'Snoozed')}
        count={day.snoozed.length}
        open={open.has('snoozed')}
        onToggle={toggle}
      >
        {day.snoozed.map(({ item, until }) => threadRow(item, 'snoozed', until))}
      </Shelf>
    )
  }
  return (
    <div data-doom-sidebar="" className="flex min-h-0 flex-1 flex-col" {...keys}>
      {notices}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* On the first heading's line, which stays put, so neither needs a bar of its own. */}
        <div className="absolute top-0 right-[11px] z-20 flex h-9 items-center gap-0.5">
          {tools}
        </div>
        <div className="worktree-sidebar-scrollbar flex min-h-0 flex-1 flex-col gap-2 overflow-x-hidden overflow-y-auto pb-4 pl-2">
          {DOOM_ORDER.map((section) => (
            <Fragment key={section}>{sections[section]()}</Fragment>
          ))}
        </div>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  return (
    <section aria-label={title}>
      <h3 className="sticky top-0 z-10 flex h-9 items-center bg-worktree-sidebar px-2 text-xs text-(--doom-ink-3)">
        {title}
      </h3>
      {children}
    </section>
  )
}

function MoreRow({
  id,
  label,
  onOpen
}: {
  id: string
  label: string
  onOpen: () => void
}): React.JSX.Element {
  return (
    <DoomRowFrame id={`more:${id}`} label={label} onOpen={onOpen} className="h-8 px-2">
      <span className="text-xs text-(--doom-ink-3)">{label}</span>
    </DoomRowFrame>
  )
}

function More({
  id,
  hidden,
  open,
  onToggle
}: {
  id: DoomFold
  hidden: number
  open: boolean
  onToggle: (id: DoomFold) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  return hidden > 0 || open ? (
    <MoreRow
      id={id}
      label={
        open
          ? t('doom.sidebar.fewer', 'Show fewer')
          : t('doom.sidebar.more', '{{count}} more', { count: hidden })
      }
      onOpen={() => onToggle(id)}
    />
  ) : null
}

function Shelf({
  id,
  title,
  count,
  open,
  onToggle,
  children
}: {
  id: DoomFold
  title: string
  count: number
  open: boolean
  onToggle: (id: DoomFold) => void
  children: ReactNode
}): React.JSX.Element | null {
  if (count === 0) {
    return null
  }
  return (
    <section aria-label={title}>
      <DoomRowFrame
        id={`shelf:${id}`}
        label={`${title}, ${count}`}
        expanded={open}
        onOpen={() => onToggle(id)}
        className="h-8 px-2"
      >
        <span className="flex-1 text-xs text-(--doom-ink-3)">{title}</span>
        <span className="text-2xs text-(--doom-ink-3) tabular-nums">{count}</span>
      </DoomRowFrame>
      {open ? <div className="pb-2">{children}</div> : null}
    </section>
  )
}
