import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Navigate } from '../building/places'
import { useWorkshopItems, type WorkshopItem } from '../workshop/use-workshop'
import { useWorkshopSettings } from '../workshop/preferences'
import { pieceAction } from './action'
import { deskProject } from './desk-project'
import type { Company } from '../company/roster'
import type { Piece, SpaceLayout } from './types'

type Tool = Extract<ReturnType<typeof pieceAction>, { kind: 'tool' }>
type ToolRequest = {
  instanceId: string
  positionId: string
  revision: number
  action: Tool
}

type Props = {
  action: Tool
  check: (items: WorkshopItem[]) => ReturnType<typeof pieceAction>
  close: () => void
  go: Navigate
}

// Read one owner's catalog on demand, never one subscription per furnished desk.
function CheckedTool({ action, check, close, go }: Props) {
  const { station, target } = action
  const { personId, itemId, projectId } = target
  const store = useWorkshopItems(personId, projectId)
  const pending =
    store.loading ||
    (station === 'wiring' && store.checkingTools) ||
    (station === 'discovery' && store.main && !store.news.data && !store.newsProblem)
  const finished = useRef(false)
  useEffect(() => {
    if (pending || finished.current) {
      return
    }
    finished.current = true
    const now = store.bot?.id === personId && check(store.items)
    close()
    if (
      now &&
      now.kind === 'tool' &&
      now.station === station &&
      now.target.itemId === itemId &&
      now.target.personId === personId &&
      now.target.projectId === projectId
    ) {
      go(now.station, now.target)
    } else {
      toast.info('这件工具已停用或暂时无法核实，请到工务间检查。')
    }
  }, [pending, store.bot, store.items, check, close, go, station, itemId, personId, projectId])
  return null
}

export function useDeskAction(
  positionId: string | null,
  layout: SpaceLayout | undefined,
  assigned: Map<string, Piece> | undefined,
  company: Company,
  site: string | undefined,
  go: Navigate
) {
  const settings = useWorkshopSettings()
  const [request, inspect] = useState<ToolRequest>()
  if (request && (request.positionId !== positionId || request.revision !== layout?.revision)) {
    inspect(undefined)
  }
  function resolve(id: string, items?: WorkshopItem[]) {
    return layout && assigned && pieceAction(layout, id, assigned, company, settings, site, items)
  }
  function select(instanceId: string) {
    const action = resolve(instanceId)
    if (action?.kind === 'tool' && positionId && layout) {
      inspect({ action, positionId, instanceId, revision: layout.revision })
    } else {
      inspect(undefined)
    }
    if (action?.kind === 'person' && !site && positionId && layout && assigned) {
      const room = deskProject(layout.plan, instanceId, action.id, assigned.get(action.id), company)
      if (room) {
        // Keep the same live membership, release and archive checks as a project room.
        const next = pieceAction(layout, instanceId, assigned, company, settings, room)
        if (next?.kind === 'project' && next.id === action.id) {
          return next
        }
      }
    }
    return action
  }
  const verification = request && (
    <CheckedTool
      key={request.instanceId}
      action={request.action}
      check={(items) => resolve(request.instanceId, items)}
      close={() => inspect(undefined)}
      go={go}
    />
  )
  return { select, verification }
}
