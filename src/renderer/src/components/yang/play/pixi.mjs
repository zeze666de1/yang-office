// Adapted from Claw-Empire 2.0.4 © 2026 GreenSheep01201 (Apache-2.0) and our nine-seat prototype.
// See resources/yang/scene/NOTICE.txt. Keep WebGPU canvas overloads outside the renderer TS graph.
import { ColorMatrixFilter, Container, Graphics, Rectangle, Sprite, Texture } from 'pixi.js'
import { acquire, release, sourceFor, trimSources, width, height } from './renderer.mjs'
import { sheets } from '../scene/art'
import { actorFrame, crewKind, flipped, spriteSize } from './cast'
import { facing } from './blocking'
import { crewArt } from '../rooms/crew'

/** @type {typeof import('./pixi.mjs').drawRoom} */
export async function drawRoom(host, room, signal, actions) {
  const images = await Promise.all([room.art.url, ...sheets, crewArt('boss').url].map(actions.load))
  if (signal.aborted) {
    return
  }
  const state = await acquire()
  if (signal.aborted) {
    release(state, false)
    return
  }
  const { app } = state
  const sources = images.map((resource) => sourceFor(state, resource))
  const active = new Set(images.map((image) => image.src))
  trimSources(state, active)
  const frames = []
  const cast = new Map()
  const colours = new Map()
  let lost = false
  function destroy() {
    host.removeAttribute('data-live')
    release(state, lost, frames)
    for (const filter of colours.values()) {
      filter.destroy()
    }
    lost = true
  }
  signal.addEventListener('abort', destroy, { once: true })
  try {
    const canvas = app.canvas
    canvas.setAttribute('aria-hidden', 'true')
    canvas.addEventListener(
      'webglcontextlost',
      () => {
        lost = true
        host.removeAttribute('data-live')
      },
      { signal }
    )
    const crop = (source, col, row, cols, rows) => {
      const w = source.width / cols
      const h = source.height / rows
      const texture = new Texture({ source, frame: new Rectangle(col * w, row * h, w, h) })
      frames.push(texture)
      return texture
    }
    const art = room.art
    const paper = crop(sources[0], art.col, art.row, art.columns, art.rows)
    const sprites = Array.from({ length: 9 }, (_, i) =>
      sources.slice(1, 4).map((s) => crop(s, i % 3, Math.floor(i / 3), 3, 3))
    )
    const crew = new Map(
      ['boss', 'fairy', 'maintenance'].map((kind) => [
        kind,
        [0, 1, 2].map((frame) => {
          const texture = new Texture({
            source: sources[4],
            frame: new Rectangle(...crewArt(kind, frame).rect)
          })
          frames.push(texture)
          return texture
        })
      ])
    )
    const actionTextures = new Map()
    function actionTexture(art) {
      if (!actionTextures.has(art)) {
        const image = actions.decoded.get(art.url)
        active.add(image.src)
        const texture = new Texture({
          source: sourceFor(state, image),
          frame: new Rectangle(...art.rect)
        })
        trimSources(state, active)
        frames.push(texture)
        actionTextures.set(art, texture)
      }
      return actionTextures.get(art)
    }
    app.stage.sortableChildren = true
    function addPaper(depth) {
      const sprite = new Sprite(paper)
      sprite.width = width
      sprite.height = height
      sprite.zIndex = depth
      app.stage.addChild(sprite)
      return sprite
    }
    // In these two rooms the CSS floor also carries the collection, below the cast.
    if (room.key !== 'boss' && room.key !== 'maintenance') {
      addPaper(-1)
    }
    for (const layer of room.layout.foreground) {
      const front = addPaper(layer.depth)
      const mask = new Graphics()
        .poly(layer.outline.flatMap(([x, y]) => [(x * width) / 100, (y * height) / 100]))
        .fill(0xffffff)
      front.mask = mask
      app.stage.addChild(mask)
    }
    function actorArt() {
      const group = new Container()
      const shadow = new Graphics().ellipse(0, -0.02, 0.25, 0.046).fill(0x3b2149)
      shadow.alpha = 0.31
      const body = new Sprite(sprites[0][0])
      body.anchor.set(0.5, 1)
      group.addChild(shadow, body)
      app.stage.addChild(group)
      return { group, body, hue: 0 }
    }
    function drawActor(actor, time) {
      if (!cast.has(actor)) {
        cast.set(actor, actorArt())
      }
      const visual = cast.get(actor)
      const { group, body } = visual
      const [x, y] = actor.foot
      const walking = actor.path.length > 0
      const airborne = actor.person?.fairy === true
      const hue = airborne ? (actor.person.uniform?.hue ?? 0) : 0
      if (hue !== visual.hue) {
        if (hue && !colours.has(hue)) {
          const filter = new ColorMatrixFilter()
          filter.hue(hue, false)
          colours.set(hue, filter)
        }
        body.filters = hue ? [colours.get(hue)] : null
        visual.hue = hue
      }
      const size = (height * spriteSize(actor)) / 100
      group.zIndex = y + 0.001
      group.position.set(Math.round((x * width) / 100), Math.round((y * height) / 100))
      group.scale.set(size)
      const kind = crewKind(actor)
      const textures = kind ? crew.get(kind) : sprites[actor.avatar]
      const pose = actions.pose(actor)
      const texture = pose ? actionTexture(pose) : textures?.[actorFrame(actor, time, room.quiet)]
      body.visible = !!texture
      if (!texture) {
        return
      }
      body.texture = texture
      const scale = 1 / body.texture.height
      const flip = pose ? facing(actor) : flipped(actor, facing(actor))
      body.scale.set(flip ? -scale : scale, scale)
      body.y =
        0.025 - (walking && !room.quiet ? 0.026 * Math.abs(Math.sin(actor.walking * 0.62)) : 0)
      if (actor.visitor === 'knock' && !room.quiet) {
        body.y -= Math.abs(Math.sin(Math.min(1, (time - actor.since) / 0.62) * Math.PI * 2)) * 0.032
      }
      if (airborne) {
        body.y -= 0.13 + (room.quiet ? 0 : Math.sin(time * 3.5 + actor.phase) * 0.057)
      }
    }
    function draw() {
      if (lost) {
        return
      }
      for (const [actor, visual] of cast) {
        if (actor !== room.boss && room.people.get(actor.person?.id) !== actor) {
          visual.group.destroy({ children: true })
          cast.delete(actor)
        }
      }
      drawActor(room.boss, room.time)
      for (const actor of room.people.values()) {
        drawActor(actor, room.time)
      }
      app.render()
    }
    draw()
    host.prepend(canvas)
    host.dataset.live = 'true'
    return draw
  } catch (error) {
    signal.removeEventListener('abort', destroy)
    lost = true
    destroy()
    throw error
  }
}
