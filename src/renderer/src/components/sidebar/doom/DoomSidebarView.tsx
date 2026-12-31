import { Fragment, useState, type ReactNode } from 'react'
import { SnoozeWakeTime } from '@/components/sidebar/threads/snooze/SnoozeWakeTime'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { isBusy, type DoomBot, type DoomDay, type DoomItem } from './doom-day'
import { DOOM_ORDER, DOOM_ROWS, type DoomSection } from './doom-layout'
import { DoomRowFrame } from './DoomRow'
import { useDoomKeys } from './use-doom-keys'
import './doom-sidebar.css'

/** Up to this many questions show in full; more keep to one line each. */
const WHOLE_QUESTIONS = 3
/** Past this many, only the longest waits show, so bots and threads stay in view. */
const NEEDS_SHOWN = 6
const NEEDS_SHOWN_OF_MANY = 5
const THREADS_SHOWN = 7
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
  const { need: Need, thread: Thread, worker: Worker, bot: BotRow } = DOOM_ROWS
  const isCurrent = (item: DoomItem) => item.key === currentKey
  const threadRow = (item: DoomItem, kind: DoomRowKind = 'open', end?: ReactNode) => (
    <Fragment key={item.key}>
      {wrap(
        item,
        kind,
        <Thread item={item} current={isCurrent(item)} end={end} actions={actions?.(item, kind)} />
      )}
    </Fragment>
  )
  const count = day.needs.length
  const needs =
    open.has('needs') || count <= NEEDS_SHOWN
      ? day.needs
      : day.needs.filter((item, index) => index < NEEDS_SHOWN_OF_MANY || isCurrent(item))
  // Whatever the cap, the unseen, the running and the row in front always show.
  const threads = open.has('threads')
    ? day.threads
    : day.threads.filter(
        (item, index) =>
          index < THREADS_SHOWN || item.state === 'new' || isBusy(item) || isCurrent(item)
      )
  const bots = open.has('bots') ? day.bots : day.bots.slice(0, BOTS_SHOWN)
  const sections: Record<DoomSection, () => ReactNode> = {
    needs: () =>
      count > 0 ? (
        <section aria-label={t('doom.sidebar.needsYou', 'Needs you')}>
          {needs.map((item) => (
            <Fragment key={item.key}>
              {wrap(
                item,
                'open',
                <Need
                  item={item}
                  current={isCurrent(item)}
                  whole={count <= WHOLE_QUESTIONS}
                  actions={actions?.(item, 'open')}
                />
              )}
            </Fragment>
          ))}
          <More
            id="needs"
            hidden={count - needs.length}
            open={open.has('needs')}
            onToggle={toggle}
            accent
          />
        </section>
      ) : null,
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
    threads: () =>
      day.threads.length > 0 ? (
        <Section title={t('doom.sidebar.threads', 'Threads')}>
          {threads.map((item) => threadRow(item))}
          <More
            id="threads"
            hidden={day.threads.length - threads.length}
            open={open.has('threads')}
            onToggle={toggle}
          />
        </Section>
      ) : null,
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
        {day.snoozed.map(({ item, until }) =>
          threadRow(item, 'snoozed', <SnoozeWakeTime until={until} />)
        )}
      </Shelf>
    )
  }
  return (
    <div data-doom-sidebar="" className="flex min-h-0 flex-1 flex-col" {...keys}>
      <header className="flex h-11 shrink-0 items-center gap-0.5 pr-2 pl-4">
        <h2
          data-doom-fade=""
          className="flex-1 text-[13px] leading-5 font-medium"
          aria-live="polite"
        >
          {count > 0
            ? t('doom.sidebar.needYou', '{{count}} need you', {
                count,
                defaultValue_one: '{{count}} needs you'
              })
            : t('doom.sidebar.nothing', 'Nothing needs you')}
        </h2>
        {tools}
      </header>
      {notices}
      <div className="worktree-sidebar-scrollbar flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto px-2 pb-4">
        {DOOM_ORDER.map((section) => (
          <Fragment key={section}>{sections[section]()}</Fragment>
        ))}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }): React.JSX.Element {
  return (
    <section aria-label={title}>
      <h3 className="flex h-7 items-center px-2 text-xs text-(--doom-ink-3)">{title}</h3>
      {children}
    </section>
  )
}

function MoreRow({
  id,
  label,
  accent = false,
  onOpen
}: {
  id: string
  label: string
  accent?: boolean
  onOpen: () => void
}): React.JSX.Element {
  return (
    <DoomRowFrame id={`more:${id}`} label={label} onOpen={onOpen} className="h-8 px-2">
      <span className={cn('text-xs', accent ? 'text-(--doom-accent)' : 'text-(--doom-ink-3)')}>
        {label}
      </span>
    </DoomRowFrame>
  )
}

function More({
  id,
  hidden,
  open,
  accent,
  onToggle
}: {
  id: DoomFold
  hidden: number
  open: boolean
  accent?: boolean
  onToggle: (id: DoomFold) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  return hidden > 0 || open ? (
    <MoreRow
      id={id}
      accent={accent && !open}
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
