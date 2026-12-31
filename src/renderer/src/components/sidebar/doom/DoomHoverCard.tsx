import { useState, type ReactElement } from 'react'
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card'
import { ThreadRowTime } from '@/components/sidebar/threads/unified/ThreadRowTime'
import type { DoomItem } from './doom-day'
import { useStateWord } from './DoomRow'

/** Everything a bot's row leaves out: the full job, its model, its computer and how long. */
export function DoomHoverCard({
  item,
  children
}: {
  item: DoomItem
  children: ReactElement
}): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const word = useStateWord(item.state)
  const facts = [item.bot?.name, item.model, item.machine].filter(
    (fact) => fact && fact !== item.title
  )
  return (
    <HoverCard open={open} onOpenChange={setOpen} openDelay={400} closeDelay={80}>
      <HoverCardTrigger asChild>
        <div>{children}</div>
      </HoverCardTrigger>
      {open ? (
        <HoverCardContent side="right" align="start" sideOffset={12} className="w-72">
          <p className="text-[13px] leading-5 font-medium text-pretty">{item.title}</p>
          {item.line ? (
            <p className="mt-1 text-xs text-pretty text-muted-foreground">{item.line}</p>
          ) : null}
          <p className="mt-2.5 text-xs text-muted-foreground">{facts.join(' · ')}</p>
          {word && item.at < Number.MAX_SAFE_INTEGER ? (
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
              {word}
              <ThreadRowTime at={item.at} layout="corner" />
            </p>
          ) : null}
        </HoverCardContent>
      ) : null}
    </HoverCard>
  )
}
