// A room owns its Pixi application exclusively. When walking to the next room we can reuse
// the context and the artwork without retaining a room, actor, DOM host or business records.
import { Application, ImageSource } from 'pixi.js'
import 'pixi.js/unsafe-eval'

export const width = 1536
export const height = 1024
let idle
let timer

function dispose(state) {
  // TextureStyle.destroy can emit a final styleChange. Pixi's texture system
  // needs its renderer (and its GC) alive until every source has detached.
  for (const source of state.sources.values()) {
    source.destroy()
  }
  state.sources.clear()
  state.app.destroy(true, { children: true })
}

function expire() {
  if (idle) {
    const state = idle
    idle = undefined
    dispose(state)
  }
}

export async function acquire() {
  if (idle) {
    const state = idle
    idle = undefined
    clearTimeout(timer)
    if (!state.app.renderer.gl?.isContextLost()) {
      return state
    }
    dispose(state)
  }
  const app = new Application()
  await app.init({
    width,
    height,
    autoStart: false,
    preference: 'webgl',
    backgroundAlpha: 0,
    antialias: false,
    resolution: 1,
    hello: false,
    eventMode: 'none',
    eventFeatures: { move: false, globalMove: false, click: false, wheel: false }
  })
  return { app, sources: new Map() }
}

export function release(state, lost, frames = []) {
  const { app } = state
  app.canvas.remove()
  for (const child of app.stage.removeChildren()) {
    child.destroy({ children: true })
  }
  for (const texture of frames) {
    texture.destroy()
  }
  if (lost || idle) {
    dispose(state)
    return
  }
  idle = state
  timer = window.setTimeout(expire, 12000)
}

// Keep at most ten bundled sheets, enough for all eight actor sheets plus two backgrounds.
// User pictures never enter this path. Source lifetimes belong to the Pixi context above.
export function sourceFor(state, resource) {
  const { sources } = state
  const key = resource.src
  let source = sources.get(key)
  if (source) {
    sources.delete(key)
  } else {
    source = new ImageSource({ resource, scaleMode: 'nearest' })
  }
  sources.set(key, source)
  return source
}

export function trimSources(state, active) {
  for (const [url, source] of state.sources) {
    if (state.sources.size <= 10) {
      break
    }
    if (!active.has(url)) {
      state.sources.delete(url)
      source.destroy()
    }
  }
}
