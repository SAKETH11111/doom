import type { ComponentProps } from 'react'
import { Ellipsis } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import SidebarToolbar from '@/components/sidebar/chrome/SidebarToolbar'
import { SidebarSettingsHelpMenu } from '@/components/sidebar/chrome/SidebarSettingsHelpMenu'
import { useTranslate } from '@/i18n/use-translate'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { undoLast, useDoomUndo } from './doom-undo'
import { chooseDoomSidebar } from './doom-sidebar-switch'
import './doom-sidebar.css'

type Props = ComponentProps<typeof SidebarToolbar> & { active: boolean }

/** Settings and Help, the last undo, and one menu for every page Orca's sidebar lists as rows. */
export function DoomFooter({ active, ...toolbar }: Props): React.JSX.Element {
  const t = useTranslate()
  const notice = useDoomUndo((state) => state.notice)
  const undoKeys = navigator.userAgent.includes('Mac') ? '\u2318Z' : 'Ctrl+Z'
  if (!active) {
    return (
      <>
        <div className="px-2 pb-1">
          <Button
            variant="ghost-muted"
            size="xs"
            className="w-full"
            onClick={() => chooseDoomSidebar(true)}
          >
            {t('doom.sidebar.useDoom', 'Use Doom’s sidebar')}
          </Button>
        </div>
        <SidebarToolbar {...toolbar} />
      </>
    )
  }
  return (
    <footer data-doom-sidebar="" className="flex h-11 shrink-0 items-center gap-1 px-2.5">
      <SidebarSettingsHelpMenu />
      <div className="flex min-w-0 flex-1 justify-end" aria-live="polite">
        {notice ? (
          <span className="flex min-w-0 items-center gap-1 text-xs text-(--doom-ink-3)">
            <span data-doom-fade="">{notice.label}</span>
            <Button variant="ghost" size="xs" onClick={undoLast}>
              {t('common.undo', 'Undo')}
              <span className="text-(--doom-ink-3)">{undoKeys}</span>
            </Button>
          </span>
        ) : null}
      </div>
      <DoomMoreMenu {...toolbar} />
    </footer>
  )
}

function DoomMoreMenu({
  workspaceBoardAvailable,
  onWorkspaceBoardToggle
}: ComponentProps<typeof SidebarToolbar>): React.JSX.Element {
  const t = useTranslate()
  const skills = useAppStoreKey('settings', (settings) => settings?.skillsPageAvailable === true)
  const dashboard = useAppStoreKey(
    'settings',
    (settings) => settings?.experimentalAgentDashboardPopout === true
  )
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost-muted"
          size="icon-xs"
          type="button"
          aria-label={t('doom.sidebar.moreMenu', 'More')}
        >
          <Ellipsis className="size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="min-w-48">
        <DropdownMenuItem onSelect={() => appStoreActions.openTaskPage()}>
          {t('doom.sidebar.tasks', 'Tasks')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => appStoreActions.openAutomationsPage()}>
          {t('auto.components.sidebar.SidebarNav.f323383e9a', 'Automations')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => appStoreActions.openActivityPage()}>
          {t('doom.sidebar.activity', 'Activity')}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => appStoreActions.openArtifactsPage()}>
          {t('auto.components.sidebar.SidebarNav.artifacts', 'Artifacts')}
        </DropdownMenuItem>
        {skills ? (
          <DropdownMenuItem onSelect={() => appStoreActions.openSkillsPage()}>
            {t('auto.components.sidebar.SidebarNav.skills', 'Skills')}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => appStoreActions.openMobilePage()}>
          {t('auto.components.sidebar.SidebarNav.1b5c41caee', 'Orca Mobile')}
        </DropdownMenuItem>
        {dashboard ? (
          <DropdownMenuItem onSelect={() => appStoreActions.setAgentDashboardDrawerOpen(true)}>
            {t('doom.sidebar.dashboard', 'Agent dashboard')}
          </DropdownMenuItem>
        ) : null}
        {workspaceBoardAvailable ? (
          <DropdownMenuItem onSelect={onWorkspaceBoardToggle}>
            {t('auto.components.sidebar.SidebarToolbar.49f62c5665', 'Workspace board')}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => chooseDoomSidebar(false)}>
          {t('doom.sidebar.useOrca', 'Projects and workspaces')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
