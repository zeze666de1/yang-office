import type { PackKey } from './storage'
import type { AssetEvent, AssetPart, AssetPreview, AssetRef, AssetTarget } from './types'

export function packKey({ packId, version }: PackKey): string {
  return JSON.stringify([packId, version])
}

export function targetKey(target: AssetTarget): string {
  if ('botId' in target) {
    return JSON.stringify(['person', target.botId, target.part])
  }
  if (!('instanceId' in target)) {
    return JSON.stringify(['finish', target.roomId, target.part])
  }
  // space/schema.distinctIds covers every room and storage. Keep the original room
  // on the receipt, but follow the same physical object when it moves.
  return JSON.stringify(['piece', target.instanceId])
}

export function previewAt(preview: AssetPreview | undefined, target: AssetTarget) {
  if (preview && 'instanceId' in target && 'instanceId' in preview.target) {
    return preview.target.roomId === target.roomId ? preview : undefined
  }
  return preview
}

export function layerTarget(roomId: string, id: string): AssetTarget {
  if (id === 'shell/floor' || id === 'shell/wall') {
    return { roomId, part: id === 'shell/wall' ? 'wall' : 'floor' }
  }
  return { roomId, instanceId: id }
}

export function compatible(target: AssetTarget, part: AssetPart): boolean {
  if ('botId' in target) {
    return (
      !!target.botId &&
      part.slot === target.part &&
      (part.kind === 'hair' ||
        part.kind === 'outfit' ||
        part.kind === 'action' ||
        part.kind === 'accessory')
    )
  }
  if (!target.roomId) {
    return false
  }
  return 'instanceId' in target
    ? !!target.instanceId &&
        (target.slot === undefined || target.slot === part.slot) &&
        (part.kind === 'furniture' || part.kind === 'object')
    : part.kind === 'style' && target.part === part.slot
}

/** Replay per-object changes, never by catalogue id. Unmount also removes buried versions. */
export function bindings(events: readonly AssetEvent[]): Map<string, AssetEvent[]> {
  const stacks = new Map<string, AssetEvent[]>()
  for (const event of events) {
    const id = targetKey(event.target)
    const stack = stacks.get(id) ?? []
    if (event.operation === 'adopt') {
      stack.push(event)
      stacks.set(id, stack)
    } else if (event.operation === 'undo') {
      stacks.set(
        id,
        stack.filter((item) => item.id !== event.id)
      )
    } else {
      stacks.set(
        id,
        stack.filter((item) => packKey(item.ref) !== packKey(event.ref))
      )
    }
  }
  return stacks
}

export function asEvent(
  preview: AssetPreview,
  operation: AssetEvent['operation'],
  result: AssetRef | null
): AssetEvent {
  return {
    id: preview.id,
    target: preview.target,
    ref: preview.ref,
    origin: preview.origin,
    registration: preview.registration,
    attribution: preview.attribution,
    previous: preview.previous,
    operation,
    result,
    at: Date.now()
  }
}

export function recordUnmount(
  key: string,
  events: AssetEvent[],
  stacks: Map<string, AssetEvent[]>,
  available: (ref: AssetRef) => boolean
) {
  const next = [...events]
  for (const stack of stacks.values()) {
    const removed = stack.findLast((item) => packKey(item.ref) === key)
    if (removed) {
      const fallback = stack.findLast((item) => packKey(item.ref) !== key && available(item.ref))
      next.push(asEvent(removed, 'unload', fallback?.ref ?? null))
    }
  }
  return next
}
