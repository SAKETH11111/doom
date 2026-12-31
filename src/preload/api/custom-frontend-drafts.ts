import { ipcRenderer } from 'electron'

export const customFrontendDraftApi =
  process.argv.includes('--orca-file-drafts') && /^https?:$/.test(window.location.protocol)
    ? {
        customFrontendDrafts: (request: string): Promise<unknown> =>
          ipcRenderer.invoke('app:customFrontendDrafts', request)
      }
    : {}
