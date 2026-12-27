import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAppStore } from '@/store'
import { locateRoom } from './building/directors'
import type { Navigate, Place } from './building/places'
import { onOfficeVisit, type Route } from './building/route'
import type { Company } from './company/roster'
import type { Growth } from './growth/use-growth'
import { currentSpace, roomFor, spaceHistory } from './space'
import { findPiece, visitSite } from './works/site'
import { getWorksProgress } from './works/store'

type Site = { roomId: string; instanceId?: string; personId?: string }

function siteOf(event: Event): Site | undefined {
  if (!(event instanceof CustomEvent)) {
    return
  }
  const value: unknown = event.detail
  if (!value || typeof value !== 'object' || !('roomId' in value)) {
    return
  }
  const { roomId } = value
  const instanceId = 'instanceId' in value ? value.instanceId : undefined
  const personId = 'personId' in value ? value.personId : undefined
  if (
    typeof roomId === 'string' &&
    roomId &&
    (instanceId === undefined || (typeof instanceId === 'string' && instanceId)) &&
    (personId === undefined || (typeof personId === 'string' && personId))
  ) {
    return { roomId, instanceId, personId }
  }
  return undefined
}

function findTarget(root: HTMLElement, { roomId, instanceId, personId }: Site) {
  if (instanceId) {
    const legacy = instanceId.startsWith(`${roomId}/`)
      ? instanceId.slice(roomId.length + 1)
      : undefined
    const spots = root.querySelectorAll<HTMLElement>('[data-spot]')
    for (const spot of spots) {
      if (spot.dataset.spot === `piece/${instanceId}` || (legacy && spot.dataset.spot === legacy)) {
        return spot
      }
    }
  } else if (personId) {
    for (const actor of root.querySelectorAll<HTMLElement>('[data-play-person]')) {
      if (actor.dataset.playPerson === personId) {
        return actor.querySelector<HTMLElement>('button')
      }
    }
  }
  return null
}

/** Landing on a work site must not click a tool, open a chat or send a command. */
export function useWorksVisit(
  places: Place[],
  growth: ReadonlyMap<string, Growth>,
  visibleRoom: string | undefined,
  travel: (room: Place, personId?: string) => void
) {
  const root = useRef<HTMLElement>(null)
  const [site, select] = useState<Site & { profile: string | null }>()
  const [visit, advance] = useState(0)
  const receive = useEffectEvent((event: Event) => {
    const next = siteOf(event)
    if (!next) {
      return
    }
    const room = locateRoom(places, next.roomId, growth).place
    if (room.id !== next.roomId) {
      toast.error('这间房已不在楼里，请核对工单地点。')
      return
    }
    select({ ...next, profile: useAppStore.getState().activeOrcaProfileId })
    advance((n) => n + 1)
    travel(room, next.personId)
  })
  useEffect(() => {
    const open = (event: Event) => receive(event)
    window.addEventListener('yang:works:visit', open)
    return () => window.removeEventListener('yang:works:visit', open)
  }, [])
  useEffect(() => {
    const scene = root.current
    if (!scene || !site || visibleRoom !== site.roomId || (!site.instanceId && !site.personId)) {
      return
    }
    // Room is lazy. Observe only this scene, and stop on success, timeout or another navigation.
    const observer = new MutationObserver(locate)
    const timer = window.setTimeout(() => {
      stop()
      select(undefined)
      toast.info(site.instanceId ? '已到现场，原物件不在这里了。' : '已到现场，这位同事暂时不在。')
    }, 4000)
    function stop() {
      observer.disconnect()
      window.clearTimeout(timer)
    }
    function locate() {
      if (!scene || !site) {
        return
      }
      if (site.profile !== useAppStore.getState().activeOrcaProfileId) {
        stop()
        select(undefined)
        return
      }
      const target = findTarget(scene, site)
      if (target) {
        stop()
        target.focus({ preventScroll: true })
        target.animate?.(
          [{ outline: '4px solid var(--yo-orange)' }, { outline: '3px solid transparent' }],
          { duration: 2800 }
        )
        select(undefined)
      }
    }
    observer.observe(scene, { childList: true, subtree: true })
    locate()
    return stop
  }, [site, visibleRoom])
  return { root, visit }
}

/** Register after useWorksVisit so the first visit survives the lazy workbench → office switch. */
export function useOfficeVisit(
  company: Company,
  places: Place[],
  growth: ReadonlyMap<string, Growth>,
  answer: (id: string) => void,
  go: Navigate
) {
  const siteReady =
    company.state !== 'loading' && (company.groupsLoaded || company.state !== 'ready')
  const visit = useEffectEvent((next: Route) => {
    if (next.workSite) {
      const { roomId, instanceId } = next.workSite
      const id = next.entry?.workOrderId
      const space = currentSpace()
      let target
      try {
        target = id ? getWorksProgress(id)?.target : undefined
      } catch {
        toast.info('暂时读不到原单，请回原群核对。')
        return
      }
      const here = target ? findPiece(space, target) : undefined
      const destination = here?.room.id ?? roomId
      const room = locateRoom(places, destination, growth).place
      const matches = id
        ? target?.instanceId === instanceId && here && here.piece.kindId === target.kindId
        : roomFor(room, space).pieces.some((piece) => piece.instanceId === instanceId)
      if (matches && room.id === destination && !spaceHistory().problem) {
        visitSite(destination, instanceId)
      } else if (id) {
        go('company', { entry: next.entry })
        toast.info('现场已变化，已打开原工单。')
      } else {
        toast.info('原件已不在这里，请回原群核对。')
      }
    } else if (next.answer) {
      answer(next.answer)
    } else if (next.desk) {
      go(next.desk, next)
    }
  })
  useEffect(() => onOfficeVisit(visit, siteReady), [siteReady])
}
