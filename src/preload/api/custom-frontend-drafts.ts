import { ipcRenderer } from 'electron'

const enabled =
  process.argv.includes('--orca-file-drafts') && /^https?:$/.test(window.location.protocol)

if (enabled) {
  const channel = new BroadcastChannel('orca-native-chat-composer-drafts')
  ipcRenderer.on('app:customFrontendDraftsChanged', (_event, keys: string[]) => {
    for (const scopeKey of keys) {
      channel.postMessage({ scopeKey })
    }
  })
}

export const customFrontendDraftApi = enabled
  ? {
      customFrontendDrafts: (request: string): Promise<unknown> =>
        ipcRenderer.invoke('app:customFrontendDrafts', request)
    }
  : {}
