import { actionArt, expressionKey, staffWalkArt, type ExpressionArt } from '../expressions'
import { crewKind, type Actor } from './cast'
import { stateOf } from '../scene/layout'
import { crewArt } from '../rooms/crew'

// Keep the sealed letter and the same wing poses as the room sprite.
export const wings: ExpressionArt[] = [0, 1, 2].map((i) => ({
  ...crewArt('fairy', i),
  width: 1254,
  height: 1254
}))

export function fairyLetter(visit: Actor['visitPose']) {
  return visit === 'ready' || visit === 'give'
    ? actionArt('fairy', visit === 'give' ? 1 : 0)
    : undefined
}

export function identityFor(actor: Actor) {
  return expressionKey(actor.avatar, crewKind(actor))
}

export function sheetStyle({ url, width, height, rect: [x, y, w, h] }: ExpressionArt) {
  return {
    backgroundImage: `url("${url}")`,
    backgroundSize: `${(width / w) * 100}% ${(height / h) * 100}%`,
    backgroundPosition: `${(x / (width - w)) * 100}% ${(y / (height - h)) * 100}%`
  }
}

// Static imports only. Keep decoded sheets on short room changes, release them after leaving.
const images = new Map<string, Promise<HTMLImageElement>>()
let readers = 0
let expire: number
function load(url: string) {
  const hit = images.get(url)
  if (hit) {
    images.delete(url)
    images.set(url, hit)
    return hit
  }
  const image = new Image()
  image.src = url
  const ready = image.decode().then(() => image)
  images.set(url, ready)
  if (images.size > 10) {
    const oldest = images.keys().next()
    if (!oldest.done) {
      images.delete(oldest.value)
    }
  }
  void ready.catch(() => {
    if (images.get(url) === ready) {
      images.delete(url)
    }
  })
  return ready
}

// Each room loads only sheets used by its cast. The fallback renderer shares the decoded images
// with Pixi, and a missed image never takes down the room, walking frames or click targets.
export function actionSheets(signal: AbortSignal, render: () => void) {
  window.clearTimeout(expire)
  readers++
  signal.addEventListener(
    'abort',
    () => {
      if (--readers === 0) {
        expire = window.setTimeout(() => images.clear(), 12000)
      }
    },
    { once: true }
  )
  const decoded = new Map<string, HTMLImageElement | null>()
  function prepare({ url, width, height }: ExpressionArt) {
    if (signal.aborted || decoded.has(url)) {
      return
    }
    decoded.set(url, null)
    void load(url).then(
      (img) => {
        if (!signal.aborted && img.naturalWidth === width && img.naturalHeight === height) {
          decoded.set(url, img)
          render()
        }
      },
      () => {}
    )
  }

  function preload(actor: Actor) {
    const walk = !crewKind(actor) && staffWalkArt(actor.avatar, 0)
    if (walk) {
      prepare(walk)
    }
    if (!actor.person || stateOf(actor.person.status) === 'busy' || actor.person.handoff) {
      prepare(actionArt(identityFor(actor)))
    }
  }

  function pose(actor: Actor) {
    if (actor.person?.fairy) {
      const art = fairyLetter(actor.visitPose)
      return art && decoded.get(art.url) ? art : undefined
    }
    if (actor.gesture !== undefined) {
      const art = actionArt(identityFor(actor), actor.gesture)
      if (decoded.get(art.url)) {
        return art
      }
    }
    const walk = !crewKind(actor) && staffWalkArt(actor.avatar, actor.frame)
    return walk && decoded.get(walk.url) ? walk : undefined
  }
  return { preload, pose, decoded, load }
}
export type ActionSheets = ReturnType<typeof actionSheets>
