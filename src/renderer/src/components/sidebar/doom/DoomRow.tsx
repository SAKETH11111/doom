import type { ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { BotAvatar } from '@/components/bots/avatars/BotAvatar'
import { BotGroupFaces } from '@/components/bots/groups/BotGroupFaces'
import { ThreadRowTime } from '@/components/sidebar/threads/unified/ThreadRowTime'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { botGroupFaces } from '#shared/bots/groups/bot-group-face-layout'
import { liveState, type DoomBot, type DoomItem, type DoomState } from './doom-day'

/** Running moves, waiting stands still, silence is a flat line. */
function DoomMark({ state }: { state: DoomState }): React.JSX.Element | null {
  switch (state) {
    case 'asks':
      return <span className="block size-1.5 rounded-full bg-(--doom-accent)" />
    case 'failed':
    case 'stopped':
      return <span className="block size-1.5 rounded-full bg-(--doom-failed)" />
    case 'working':
      return <span data-doom-running="" />
    case 'waiting':
      return <span data-doom-paused="" />
    case 'stalled':
      return <span data-doom-flat="" />
    case 'new':
    case 'quiet':
      return null
  }
}

/** "No news 40m": the answer to "what happened to that job?". */
function DoomSilence({ since }: { since: number }): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const age = useNowSnapshot(30_000, (now) => formatUiShortTimeAgo(since, locale, now), true)
  return (
    <span className="text-2xs text-(--doom-ink) tabular-nums">
      {t('doom.sidebar.noNews', 'no news {{age}}', { age })}
    </span>
  )
}

export function useStateWord(state: DoomState): string | undefined {
  const t = useTranslate()
  switch (state) {
    case 'asks':
      return t('doom.sidebar.needsYou', 'Needs you')
    case 'failed':
    case 'stopped':
      return t('doom.sidebar.failed', 'Failed')
    case 'working':
      return t('doom.sidebar.working', 'Working')
    case 'waiting':
      return t('doom.sidebar.waiting', 'Waiting')
    case 'stalled':
      return t('doom.sidebar.stalled', 'No recent news')
    case 'new':
      return t('doom.sidebar.new', 'New')
    case 'quiet':
      return undefined
  }
}

export function DoomRowFrame({
  id,
  label,
  current = false,
  expanded,
  onOpen,
  className,
  actions,
  children
}: {
  id: string
  label: string
  current?: boolean
  expanded?: boolean
  onOpen?: () => void
  className?: string
  /** Take the place of the row's end on hover and focus. */
  actions?: ReactNode
  children: ReactNode
}): React.JSX.Element {
  return (
    <div
      data-doom-row=""
      className={cn('relative', className)}
      data-current={current ? '' : undefined}
    >
      <button
        type="button"
        data-doom-target={id}
        data-thread-target=""
        aria-label={label}
        aria-current={current ? 'true' : undefined}
        aria-expanded={expanded}
        tabIndex={-1}
        onClick={onOpen}
        className="absolute inset-0 rounded-[inherit] outline-none"
      />
      <div className="pointer-events-none flex h-full min-w-0 items-center">{children}</div>
      {actions ? (
        <div data-doom-actions="" className="absolute top-0 right-1.5 flex h-8 items-center gap-1">
          {actions}
        </div>
      ) : null}
    </div>
  )
}

function DoomFace({
  owner,
  small = false
}: {
  owner: Pick<DoomBot, 'bot' | 'group'>
  small?: boolean
}): React.JSX.Element | null {
  const { bot, group } = owner
  if (group) {
    return (
      <BotGroupFaces
        faces={botGroupFaces(group.members, ({ id }) => id)}
        className="size-5"
        slot={20}
      />
    )
  }
  return bot ? (
    <BotAvatar
      bot={bot}
      className={cn('text-3xs', small ? 'size-4 rounded-sm' : 'size-5 rounded-[5px]')}
    />
  ) : null
}

/** Something that waits for the user: what it is, then what it asks, in the one accent. */
export function DoomNeedRow({
  item,
  current,
  whole,
  actions
}: {
  item: DoomItem
  current: boolean
  /** Lets the question wrap, so it can be answered without opening it first. */
  whole: boolean
  actions?: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const failed = item.state === 'failed'
  const line =
    item.line ||
    (failed
      ? t('doom.sidebar.failed', 'Failed')
      : t('doom.sidebar.asks', 'Waiting for your answer'))
  return (
    <DoomRowFrame
      id={item.key}
      label={[item.title, item.bot?.name, line].filter(Boolean).join(', ')}
      current={current}
      onOpen={item.open}
      actions={actions}
      className="px-2 py-1.5"
    >
      <div className="min-w-0 flex-1">
        <div className="flex h-5 items-center gap-2">
          <span data-doom-fade="" className="flex-1 text-[13px] leading-5 font-medium">
            {item.title}
          </span>
          {item.bot ? (
            <span data-doom-rest={actions ? '' : undefined} className="shrink-0">
              <DoomFace owner={{ bot: item.bot }} small />
            </span>
          ) : null}
        </div>
        <div
          data-doom-fade={whole ? undefined : ''}
          className={cn(
            'text-xs leading-4',
            whole && 'line-clamp-2',
            failed ? 'text-(--doom-failed)' : 'text-(--doom-accent)'
          )}
        >
          {line}
        </div>
      </div>
    </DoomRowFrame>
  )
}

/** One line: what it is, and how long ago or how it is going. */
export function DoomThreadRow({
  item,
  current,
  end,
  actions
}: {
  item: DoomItem
  current: boolean
  end?: ReactNode
  actions?: ReactNode
}): React.JSX.Element {
  const word = useStateWord(item.state)
  const { state } = item
  return (
    <DoomRowFrame
      id={item.key}
      label={[item.title, word].filter(Boolean).join(', ')}
      current={current}
      onOpen={item.open}
      actions={actions}
      className="h-8 px-2"
    >
      <span
        data-doom-fade=""
        className={cn(
          'flex-1 text-[13px] leading-5',
          state === 'new' ? 'font-medium' : current ? '' : 'text-(--doom-ink-2)'
        )}
      >
        {item.title}
      </span>
      <span
        data-doom-rest={actions ? '' : undefined}
        className="ml-2 flex shrink-0 items-center gap-1.5 text-(--doom-ink-3)"
      >
        {end ?? (
          <>
            <DoomMark state={state} />
            {state === 'stalled' ? (
              <DoomSilence since={item.at} />
            ) : (
              <ThreadRowTime at={item.at} layout="corner" />
            )}
          </>
        )}
      </span>
    </DoomRowFrame>
  )
}

/** One of a bot's workers: the job, then where it runs if there is room left. */
export function DoomWorkerRow({
  item,
  current
}: {
  item: DoomItem
  current: boolean
}): React.JSX.Element {
  const word = useStateWord(item.state)
  return (
    <DoomRowFrame
      id={item.key}
      label={[item.title, word, item.machine].filter(Boolean).join(', ')}
      current={current}
      onOpen={item.open}
      className="h-7 pr-2"
    >
      <span className="flex w-9 shrink-0 justify-center">
        <DoomMark state={item.state} />
      </span>
      {/* The end wraps out of sight when the title needs the whole line. */}
      <span className="flex h-5 min-w-0 flex-1 flex-wrap justify-between gap-x-3 overflow-hidden">
        <span
          data-doom-title=""
          className={cn(
            'max-w-full text-[13px] leading-5',
            item.state !== 'asks' && 'text-(--doom-ink-2)'
          )}
        >
          {item.title}
        </span>
        <span className="text-2xs leading-5 whitespace-nowrap text-(--doom-ink-3)">
          {item.state === 'stalled' ? <DoomSilence since={item.at} /> : item.machine}
        </span>
      </span>
    </DoomRowFrame>
  )
}

/** A bot, with a fold for its workers. */
export function DoomBotRow({
  bot,
  current,
  open,
  onToggle
}: {
  bot: DoomBot
  current: boolean
  open: boolean
  onToggle: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { workers } = bot
  const live = liveState(workers) ?? (bot.replying ? 'working' : undefined)
  const label = t('doom.sidebar.workers', '{{count}} workers', {
    count: workers.length,
    defaultValue_one: '{{count}} worker'
  })
  return (
    <DoomRowFrame
      id={bot.key}
      label={workers.length > 0 ? `${bot.name}, ${label}` : bot.name}
      current={current}
      expanded={workers.length > 0 ? open : undefined}
      onOpen={bot.open}
      className="h-8 px-2"
    >
      <span className="flex size-5 shrink-0 items-center justify-center">
        <DoomFace owner={bot} />
      </span>
      <span
        data-doom-fade=""
        className={cn(
          'ml-2 flex-1 text-[13px] leading-5',
          bot.unread ? 'font-medium' : current ? '' : 'text-(--doom-ink-2)'
        )}
      >
        {bot.name}
      </span>
      {workers.length > 0 ? (
        <button
          type="button"
          tabIndex={-1}
          data-doom-fold=""
          aria-label={label}
          onClick={onToggle}
          className="pointer-events-auto -mr-1 ml-2 flex h-6 items-center gap-1.5 rounded pr-0.5 pl-1.5 text-2xs text-(--doom-ink-3) tabular-nums hover:text-(--doom-ink)"
        >
          {live && !open ? <DoomMark state={live} /> : null}
          {workers.length}
          <ChevronRight className={cn('size-3', open && 'rotate-90')} />
        </button>
      ) : live ? (
        <DoomMark state={live} />
      ) : null}
    </DoomRowFrame>
  )
}
