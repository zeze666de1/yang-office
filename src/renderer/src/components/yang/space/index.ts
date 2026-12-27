export type {
  Office,
  Origin,
  Piece,
  RoomPlan,
  RoomRef,
  Space,
  SpaceEdit,
  SpaceFloor,
  SpaceLayout,
  SpaceResult,
  SpaceSeat,
  ToolLink
} from './types'
export { floorChoices, roomFor, layoutFor, liveLayout, previewSpace } from './layout'
export { deskPattern, findPlacement, previewDesk, type DeskPattern } from './placement'
export { seatAssignments, seatInventory } from './seats'
export { currentSpace, useSpace, commitSpace, undoSpace, redoSpace, spaceHistory } from './store'
