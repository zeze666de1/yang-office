import { useState } from 'react'
import { workTag, type WorkAttachment, type WorkOrder, type WorkTarget } from '../works/model'
import type { Mark } from './annotation'
import type { ChangeDraft } from './index'
import { sameOriginal, sameTarget } from './targets'

type Note = {
  message: string
  selection?: { mark?: Mark; frame?: number }
  scope?: 'part' | 'whole'
  items?: WorkAttachment[]
  removed?: string[]
}

// Local to the current profile and room visit. Looking at receipts never writes to the order.
export function useChangeNotes() {
  const [notes, setNotes] = useState(() => new Map<string, Note>())
  return {
    notes,
    put(key: string, note?: Note) {
      setNotes((current) => {
        const next = new Map(current)
        if (note) {
          next.set(key, note)
        } else {
          next.delete(key)
        }
        return next
      })
    }
  }
}

export function useChangeEdit(
  cache: ReturnType<typeof useChangeNotes>,
  draft: ChangeDraft,
  source: WorkTarget,
  orders: readonly WorkOrder[],
  changed: boolean
) {
  // Pin the order on entry, even if another request for this piece arrives while typing.
  const [link] = useState(() =>
    orders.find((o) =>
      draft.orderId
        ? o.id === draft.orderId && sameOriginal(source, o.target)
        : sameTarget(source, o.target)
    )
  )
  const prior =
    link &&
    (draft.orderId ||
      (sameOriginal(source, link.target) &&
        !['complete', 'installed', 'restored'].includes(link.status)))
      ? link
      : undefined
  const mismatch = (!!draft.orderId && !prior) || changed
  const key =
    link &&
    !mismatch &&
    (sameOriginal(source, link.target) ||
      (source.instanceId && link.target.kindId === source.kindId))
      ? workTag(link)
      : undefined
  const note = key ? cache.notes.get(key) : undefined
  const initialScope = draft.scope ?? prior?.scope ?? 'part'
  const initialItems = mismatch ? [] : (draft.attachments ?? prior?.attachments ?? [])
  const previous = orders.find((o) => o.id === link?.id)
  const [message, write] = useState(note?.message ?? draft.description ?? '')
  const [selection, select] = useState(note?.selection)
  const [scope, setScope] = useState(note?.scope ?? initialScope)
  const [items, attach] = useState(() => {
    // A moved piece may open without the order's photos. Keep both sets on return.
    if (!note?.items) {
      return initialItems
    }
    const kept = initialItems.filter(
      (a) => !note.removed?.includes(a.id) && !note.items?.some((item) => item.id === a.id)
    )
    return kept.concat(note.items)
  })
  const changedItems = JSON.stringify(items) !== JSON.stringify(initialItems)
  const dirty =
    message !== (draft.description ?? '') ||
    selection !== undefined ||
    scope !== initialScope ||
    changedItems
  function clear() {
    if (key && note) {
      cache.put(key)
    }
  }
  function keep() {
    if (dirty && (!key || previous?.revision !== link?.revision)) {
      return false
    }
    if (key && dirty) {
      cache.put(key, {
        message,
        selection,
        scope: scope !== initialScope ? scope : undefined,
        items: changedItems ? items : undefined,
        removed: initialItems
          .filter((a) => !items.some((item) => item.id === a.id))
          .map((a) => a.id)
      })
    } else {
      clear()
    }
    return true
  }
  return {
    prior,
    previous,
    mismatch,
    dirty,
    keep,
    clear,
    fields: { message, write, selection, select, scope, setScope, items, attach }
  }
}
