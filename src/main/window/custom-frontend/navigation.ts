import type { WebContents } from 'electron'

type Document = Pick<WebContents, 'getURL'>
const targets = new WeakMap<Document, { url: string }>()

// The runtime reload fence must follow a switch even when the new origin differs from the old one.
export function reloadDocument(contents: Document): string {
  return targets.get(contents)?.url ?? contents.getURL()
}

export function beginFrontendNavigation(contents: Document, url: string): () => void {
  const target = { url }
  targets.set(contents, target)
  return () => {
    if (targets.get(contents) === target) {
      targets.delete(contents)
    }
  }
}
