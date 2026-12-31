import type {
  NativeChatComposerDraftStorage,
  StoredNativeChatComposerDraft
} from './native-chat-composer-draft-storage'

export type UpdateSnapshot = {
  current: unknown
  sources: [string, unknown][]
  committed: string[]
}

export type DraftRequest =
  | { kind: 'load' }
  | { kind: 'read'; key: string }
  | { kind: 'write'; key: string; draft: StoredNativeChatComposerDraft; receipt?: string }
  | { kind: 'remove'; keys: readonly string[]; receipts?: readonly string[] }
  | {
      kind: 'update'
      key: string
      retire: string[]
      receipts?: readonly string[]
      expected?: UpdateSnapshot
      next?: StoredNativeChatComposerDraft | null
    }

export function createCustomFrontendDraftStorage(
  invoke: (request: string) => Promise<unknown>
): NativeChatComposerDraftStorage {
  // Keep writes ordered across the two round trips needed by a read-modify-write.
  let tail = Promise.resolve()
  function queue<T>(work: () => Promise<T>): Promise<T> {
    const result = tail.then(work)
    tail = result.then(
      () => {},
      () => {}
    )
    return result
  }
  async function call<T = void>(request: DraftRequest): Promise<T> {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: paired with the bundled draft host, whose records go through the normal draft parser.
    return (await invoke(JSON.stringify(request))) as T
  }
  return {
    loadAll: (receipts) =>
      queue(async () => {
        const loaded = await call<{ drafts: [string, unknown][]; receipts: [string, number][] }>({
          kind: 'load'
        })
        for (const [key, at] of loaded.receipts) {
          receipts?.set(key, at)
        }
        return new Map(loaded.drafts)
      }),
    read: (key) => queue(() => call<unknown>({ kind: 'read', key })),
    write: (key, draft, receipt) => queue(() => call({ kind: 'write', key, draft, receipt })),
    remove: (keys, receipts) => queue(() => call({ kind: 'remove', keys, receipts })),
    update: (key, apply, retire = [], receipts) => {
      const request: DraftRequest = { kind: 'update', key, retire: [...retire], receipts }
      return queue(async () => {
        const expected = await call<UpdateSnapshot>(request)
        const next = apply(expected.current, new Map(expected.sources), new Set(expected.committed))
        if (next !== undefined) {
          await call({ ...request, expected, next })
        }
      })
    }
  }
}
