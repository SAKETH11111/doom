import type { ReactNode } from 'react'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useNowSnapshot } from '@/lib/window-activity/use-now'
import { snoozeWakeLabel } from '../threads/snooze/snooze-presets'
import { isNews, type DoomItem, type DoomState } from './doom-day'
import { DoomRowFrame } from './DoomRow'

/** Colour asks for the user. Grey is a thread that gets on without them. */
function statusOf(state: DoomState, t: Translate): [word: string, className: string] | null {
  switch (state) {
    case 'asks':
      return [
        t('doom.sidebar.status.needsYou', 'Needs You'),
        '-mx-1 rounded bg-(--doom-chip) px-1 text-(--doom-needs-word)'
      ]
    case 'failed':
    case 'stopped':
      return [t('doom.sidebar.failed', 'Failed'), 'text-(--doom-failed-word)']
    case 'limited':
      return [t('doom.sidebar.status.limited', 'Limited'), 'text-(--doom-failed-word)']
    case 'done':
      return [t('doom.sidebar.status.done', 'Done'), 'text-(--doom-news-word)']
    case 'unread':
      return [t('doom.sidebar.new', 'New'), 'text-(--doom-news-word)']
    case 'woke':
      return [t('doom.sidebar.status.woke', 'Woke'), 'text-(--doom-news-word)']
    case 'stalled':
      return [t('doom.sidebar.status.noNews', 'No news'), 'text-(--doom-ink)']
    case 'working':
      return [t('doom.sidebar.working', 'Working'), 'text-(--doom-ink-2)']
    case 'waiting':
      return [t('doom.sidebar.waiting', 'Waiting'), 'text-(--doom-ink-3)']
    case 'quiet':
      return null
  }
}

/** Two lines in 40px: what it is and how it stands, then where and when. */
export function DoomThreadRow({
  item,
  current,
  wakes,
  actions
}: {
  item: DoomItem
  current: boolean
  /** When a snoozed thread comes back; it takes the age's place. */
  wakes?: number
  actions?: ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const time = useNowSnapshot(
    30_000,
    (now) =>
      wakes === undefined
        ? formatUiShortTimeAgo(item.at, locale, now)
        : snoozeWakeLabel(wakes, now, t),
    true
  )
  const status = statusOf(item.state, t)
  const { title, project, machine } = item
  return (
    <DoomRowFrame
      id={item.key}
      label={[title, status?.[0], project, machine, time].filter(Boolean).join(', ')}
      current={current}
      onOpen={item.open}
      thread
      className="h-10 px-2"
    >
      <div className="min-w-0 flex-1">
        <div className="flex h-[18px] items-center gap-2">
          <span
            className={cn(
              'min-w-0 flex-1 truncate text-[13px] leading-[18px]',
              isNews(item) ? 'font-medium' : !current && 'text-(--doom-ink-2)'
            )}
          >
            {title}
          </span>
          {status ? (
            <span
              className={cn(
                'flex shrink-0 items-center gap-1 text-2xs leading-4 font-medium',
                status[1]
              )}
            >
              {/* Working and Waiting are the same shape at a glance; only one of them moves. */}
              {item.state === 'working' ? <span data-doom-running="" /> : null}
              {status[0]}
            </span>
          ) : null}
        </div>
        <div className="flex items-center text-2xs leading-[14px] text-(--doom-ink-3)">
          {/* The project gives way first, and the computer only past half the line. */}
          <span className="flex min-w-0 flex-1">
            {project ? <span className="min-w-0 truncate">{project}</span> : null}
            {project && machine ? <span className="shrink-0 whitespace-pre"> · </span> : null}
            {machine ? <span className="max-w-1/2 shrink-0 truncate">{machine}</span> : null}
          </span>
          <span data-doom-rest={actions ? '' : undefined} className="shrink-0 pl-2 tabular-nums">
            {time}
          </span>
          {actions ? (
            <span
              data-doom-actions=""
              className="pointer-events-auto -my-[3px] -mr-[3px] shrink-0 gap-1 pl-2"
            >
              {actions}
            </span>
          ) : null}
        </div>
      </div>
    </DoomRowFrame>
  )
}
