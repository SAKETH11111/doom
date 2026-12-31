import { createIndexedDbNativeChatComposerDraftStorage } from './native-chat-composer-draft-indexeddb'
import type { DraftRequest, UpdateSnapshot } from './custom-frontend-draft-storage'

const storage = createIndexedDbNativeChatComposerDraftStorage(indexedDB)
const channel = new BroadcastChannel('orca-native-chat-composer-drafts')

// Coalesce edits that arrive while main forwards the previous notification.
const changed = new Set<string>()
let received = Promise.withResolvers<void>()
channel.onmessage = ({ data }) => {
  if (typeof data?.scopeKey === 'string') {
    changed.add(data.scopeKey)
    received.resolve()
  }
}

async function nextDraftChanges(): Promise<string[]> {
  await received.promise
  const keys = [...changed]
  changed.clear()
  received = Promise.withResolvers<void>()
  return keys
}

async function handleDraftRequest(raw: string): Promise<unknown> {
  const request: DraftRequest = JSON.parse(raw)
  switch (request.kind) {
    case 'load': {
      const receipts = new Map<string, number>()
      const drafts = await storage.loadAll(receipts)
      return { drafts: [...drafts], receipts: [...receipts] }
    }
    case 'read':
      return storage.read(request.key)
    case 'write':
      await storage.write(request.key, request.draft, request.receipt)
      channel.postMessage({ scopeKey: request.key })
      return
    case 'remove':
      await storage.remove(request.keys, request.receipts)
      for (const scopeKey of request.keys) {
        channel.postMessage({ scopeKey })
      }
      return
    case 'update': {
      let snapshot: UpdateSnapshot | undefined
      await storage.update(
        request.key,
        (current, sources, committed) => {
          snapshot = { current, sources: [...sources], committed: [...committed] }
          if (!request.expected) {
            return undefined
          }
          // A concurrent edit must never be overwritten by the result of an earlier read.
          if (JSON.stringify(snapshot) !== JSON.stringify(request.expected)) {
            throw new Error('The draft changed in another window')
          }
          return request.next
        },
        request.retire,
        request.receipts
      )
      if (request.expected) {
        for (const scopeKey of [request.key, ...request.retire]) {
          channel.postMessage({ scopeKey })
        }
      }
      return snapshot
    }
  }
}

Object.assign(window, { handleDraftRequest, nextDraftChanges })
