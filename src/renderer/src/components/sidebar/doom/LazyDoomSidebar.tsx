import { lazyWithPreload } from '@/app-shell/startup/lazy-with-retry'
import { SidebarLoadingStatus } from '../SidebarLoadingStatus'

const Lazy = lazyWithPreload(() =>
  import('./DoomSidebar').then((module) => ({ default: module.DoomSidebar }))
)

/** Loads after the shell, as Orca loads its own lists. */
export function DoomSidebar({ onOpen }: { onOpen: () => void }): React.JSX.Element {
  return (
    <Lazy.WithFallback
      recoveryEnabled
      onOpen={onOpen}
      fallback={<SidebarLoadingStatus section="workspaces" delayMs={350} />}
    />
  )
}
