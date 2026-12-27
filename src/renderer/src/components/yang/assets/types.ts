import type { RoomLayer } from '../rooms/module-types'
import type { Origin } from '../space/types'

export type AssetKind =
  | 'furniture'
  | 'object'
  | 'style'
  | 'hair'
  | 'outfit'
  | 'accessory'
  | 'action'

export type AssetTarget =
  | { roomId: string; instanceId: string; slot?: string }
  | { roomId: string; part: 'wall' | 'floor' }
  | { botId: string; part: string }

export type AssetRef = { packId: string; version: string; partId: string }
export type AssetAccess = 'private' | 'shared' | 'borrowed' | 'public' | 'denied'
export type AssetRegistration = {
  companyId: string
  target: AssetTarget
  origin: AssetOrigin
  at: number
}
export type AssetAttribution = {
  author: string
  source?: string
  license: string
  sha256: string
}
export type AssetPart = AssetRef &
  AssetAttribution & {
    label: string
    kind: AssetKind
    slot: string
    frames: number
  }
export type AssetOrigin = Partial<Origin> & {
  originalId: string
  originalVersion?: string
  projectId?: string
  operationId?: string
  revision?: number
  deliveryId?: string
}
export type AssetPreview = {
  target: AssetTarget
  ref: AssetRef
  origin: AssetOrigin
  registration?: AssetRegistration
  attribution?: AssetAttribution
  previous: AssetRef | null
  id: string
}
export type AssetEvent = AssetPreview & {
  operation: 'adopt' | 'undo' | 'unload'
  result: AssetRef | null
  at: number
}
export type AssetFrame = Pick<RoomLayer, 'url' | 'rect' | 'sheet'> & {
  ref: AssetRef
  changeId: string
  state: 'preview' | 'adopted'
  durationMs: number
}

export type AssetLibrary = {
  readonly companyId: string
  readonly revision: number
  readonly unavailable: readonly Pick<AssetRef, 'packId' | 'version'>[]
  subscribe(listener: () => void): () => void
  ready(): Promise<void>
  register(file: Blob, target?: AssetTarget, origin?: AssetOrigin): Promise<AssetPart[]>
  unload(packId: string, version: string): Promise<void>
  list(kind?: AssetKind, target?: AssetTarget): AssetPart[]
  access(target: AssetTarget, ref: AssetRef): AssetAccess
  setShared(target: AssetTarget, ref: AssetRef, shared: boolean): Promise<void>
  preview(target: AssetTarget, ref: AssetRef, origin: AssetOrigin): AssetPreview
  cancel(preview: AssetPreview): void
  adopt(preview: AssetPreview): Promise<AssetEvent>
  undo(target: AssetTarget, expectedChangeId?: string): Promise<AssetEvent | null>
  history(target: AssetTarget): AssetEvent[]
  frame(target: AssetTarget, index?: number): AssetFrame | null
  roomLayer(roomId: string, layer: RoomLayer, index?: number): RoomLayer
}
