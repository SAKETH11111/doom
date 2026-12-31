import { useLayoutEffect } from 'react'
import { create } from 'zustand'
import { useAppStore } from '@/store'
import { subscribeAppStoreKeys } from '@/store/use-app-store-keys'
import type { GlobalSettings } from '#shared/settings/global-settings-types'

const KEY = 'doom.sidebar.v1'

function readChoice(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'orca'
  } catch {
    return true
  }
}

const useSwitch = create<{ on: boolean }>(() => ({ on: readChoice() }))

export function chooseDoomSidebar(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'doom' : 'orca')
  } catch {
    // Storage unavailable: the choice lasts until the window closes.
  }
  useSwitch.setState({ on })
}

type View = Pick<GlobalSettings, 'experimentalUnifiedSidebar' | 'unifiedSidebarView'>

// Orca publishes its thread store only in this view.
const THREADS_VIEW: View = {
  experimentalUnifiedSidebar: true,
  unifiedSidebarView: { workspaces: false }
}

/** Lays the view over this window's settings and never saves it, so Orca's own sidebar comes back as it was. */
function holdThreadsView(): () => void {
  let own: View | undefined
  const sync = (): void => {
    const { settings } = useAppStore.getState()
    if (!settings || settings.unifiedSidebarView === THREADS_VIEW.unifiedSidebarView) {
      return
    }
    own = {
      experimentalUnifiedSidebar: settings.experimentalUnifiedSidebar,
      unifiedSidebarView: settings.unifiedSidebarView
    }
    useAppStore.setState({ settings: { ...settings, ...THREADS_VIEW } })
  }
  sync()
  const stop = subscribeAppStoreKeys(['settings'], sync)
  return () => {
    stop()
    const { settings } = useAppStore.getState()
    if (settings && own) {
      useAppStore.setState({ settings: { ...settings, ...own } })
    }
  }
}

/** Whether this window shows Doom's sidebar. Popped-out windows keep Orca's. */
export function useDoomSidebar(mainWindow: boolean): boolean {
  const on = useSwitch((state) => state.on) && mainWindow
  useLayoutEffect(() => {
    if (!on) {
      return undefined
    }
    document.documentElement.dataset.doomFrame = ''
    const release = holdThreadsView()
    return () => {
      delete document.documentElement.dataset.doomFrame
      release()
    }
  }, [on])
  return on
}
