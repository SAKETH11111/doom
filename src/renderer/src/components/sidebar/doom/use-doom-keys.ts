import { useEffect, useLayoutEffect, useRef, type FocusEvent, type KeyboardEvent } from 'react'
import { isEditableTarget } from '@/lib/text-input/focus/editable-target'
import { undoLast, useDoomUndo } from './doom-undo'

const TARGET = '[data-doom-target]'
const FLOATING = '[role="menu"], [role="dialog"], [data-radix-popper-content-wrapper]'
const isUndo = (
  event: Pick<globalThis.KeyboardEvent, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey'>
) =>
  event.key.toLowerCase() === 'z' &&
  !event.shiftKey &&
  (navigator.userAgent.includes('Mac') ? event.metaKey : event.ctrlKey)

/** One tab stop for the whole list: arrows or J and K move, Enter opens, E settles, S snoozes, Z undoes. */
export function useDoomKeys(
  currentKey: string | undefined,
  onLeave: ((list: HTMLElement) => void) | undefined
) {
  const root = useRef<HTMLDivElement>(null)
  const stop = useRef<string | undefined>(undefined)
  /** The row to take focus when the focused one leaves the list. */
  const heir = useRef<string | undefined>(undefined)
  const targets = () => [...(root.current?.querySelectorAll<HTMLElement>(TARGET) ?? [])]

  useLayoutEffect(() => {
    const all = targets()
    const find = (key: string | undefined) =>
      key === undefined ? undefined : all.find((target) => target.dataset.doomTarget === key)
    const next = find(stop.current) ?? find(heir.current) ?? find(currentKey) ?? all[0]
    for (const target of all) {
      target.tabIndex = target === next ? 0 : -1
    }
    if (
      heir.current !== undefined &&
      !find(stop.current) &&
      document.activeElement === document.body
    ) {
      heir.current = undefined
      next?.focus()
    }
  })

  // While the notice shows, undo also works from outside the list, but never from a field or a terminal.
  const offered = useDoomUndo((state) => state.notice !== null)
  useEffect(() => {
    if (!offered) {
      return undefined
    }
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (isUndo(event) && !isEditableTarget(event.target) && undoLast()) {
        event.preventDefault()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [offered])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const from = event.target instanceof HTMLElement ? event.target : null
    if (
      !from ||
      from.closest(FLOATING) ||
      isEditableTarget(from) ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey
    ) {
      return
    }
    const all = targets()
    const row = from.closest('[data-doom-row]')
    const target = row?.querySelector<HTMLElement>(TARGET)
    const at = target ? all.indexOf(target) : -1
    const press = (selector: string): boolean => {
      const button = row?.querySelector<HTMLElement>(selector)
      if (!button || at < 0) {
        return false
      }
      heir.current = (all[at + 1] ?? all[at - 1])?.dataset.doomTarget
      button.click()
      return true
    }
    const move = (to: number): boolean => {
      all[Math.max(0, Math.min(all.length - 1, to))]?.focus()
      return true
    }
    const fold = (open: boolean): boolean => {
      if (target?.getAttribute('aria-expanded') !== String(!open)) {
        return false
      }
      const button = row?.querySelector<HTMLElement>('[data-doom-fold]') ?? target
      button.click()
      return true
    }
    const handled = (): boolean => {
      switch (event.key) {
        case 'ArrowDown':
        case 'j':
          return move(at + 1)
        case 'ArrowUp':
        case 'k':
          return move(at - 1)
        case 'Home':
          return move(0)
        case 'End':
          return move(all.length - 1)
        case 'ArrowRight':
          return fold(true)
        case 'ArrowLeft':
          return fold(false)
        case 'e':
          return press('[data-doom-settle] button')
        case 's':
          return press('[data-activity-thread-control][aria-haspopup="menu"]')
        case 'z':
          return undoLast()
        case 'Escape':
          if (root.current) {
            onLeave?.(root.current)
          }
          return true
        default:
          return false
      }
    }
    if (handled()) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  function onFocus({ target }: FocusEvent<HTMLDivElement>): void {
    const key = target.closest('[data-doom-row]')?.querySelector<HTMLElement>(TARGET)
      ?.dataset.doomTarget
    if (key !== undefined) {
      stop.current = key
      for (const each of targets()) {
        each.tabIndex = each.dataset.doomTarget === key ? 0 : -1
      }
    }
  }

  return { ref: root, onKeyDown, onFocus }
}
