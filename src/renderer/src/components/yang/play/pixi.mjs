// Adapted from Claw-Empire 2.0.4 © 2026 GreenSheep01201 (Apache-2.0) and our nine-seat prototype.
// See resources/yang/scene/NOTICE.txt. Keep WebGPU canvas overloads outside the renderer TS graph.
import {
  CanvasSource,
  ColorMatrixFilter,
  Container,
  Graphics,
  ImageSource,
  Rectangle,
  Sprite,
  Texture
} from 'pixi.js'
import { figureFrame, wingFrame } from './figure'
import { acquire, release, sourceFor, trimSources, width, height } from './renderer.mjs'
import { sheets } from '../scene/art'
import { crewKind, flipped, spriteSize } from './cast'
import { facing } from './blocking'
import { crewArt } from '../rooms/crew'
import { roomLayers } from '../rooms/modules'
import { actorDepth, propOpacity, stageLayers } from '../rooms/stage'

async function loadSheet(url, actions) {
  if (!url.startsWith('blob:')) {
    return actions.load(url)
  }
  // Keep the profile's decoded pack out of the caches for bundled art.
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

// The foundation is shared with the CSS renderer and the optional collection.
// Only freestanding objects and their contents interleave with the actors' feet.
function addFurniture(stage, layers, sources, frames) {
  const textures = new Map()
  const props = []
  for (const layer of layers) {
    const { url, rect, flipX, depth } = layer
    const key = `${url}:${rect.join(',')}`
    if (!textures.has(key)) {
      const texture = new Texture({ source: sources.get(url), frame: new Rectangle(...rect) })
      textures.set(key, texture)
      frames.push(texture)
    }
    const w = (width * layer.width) / 100
    const h = (height * layer.height) / 100
    const x = (width * layer.x) / 100 + w / 2
    const y = (height * layer.y) / 100 + h
    function place(at, left, bottom, size) {
      const sprite = new Sprite(textures.get(key))
      sprite.anchor.set(0.5, 1)
      sprite.position.set(left, bottom)
      sprite.width = w
      sprite.height = size
      if (flipX) {
        sprite.scale.x *= -1
      }
      sprite.zIndex = at
      stage.addChild(sprite)
      return sprite
    }
    if (layer.shadow) {
      const shadow = place(-0.02, x + 0.02 * w, y + 0.05 * h, h * 0.28)
      shadow.tint = 0x292929
      shadow.alpha = 0.25
    }
    props.push({ layer, sprite: place(depth, x, y, h) })
  }
  return props
}

/** @type {typeof import('./pixi.mjs').drawRoom} */
export async function drawRoom(host, room, signal, actions) {
  const plan = room.space?.plan
  const layers = stageLayers.get(host) ?? (plan ? roomLayers(room.key, plan) : [])
  const objects = layers.filter((layer) => layer.depth >= 0)
  const scene = plan ? [...new Set(objects.map((layer) => layer.url))] : [room.art.url]
  const urls = [...sheets, crewArt('boss').url, ...scene]
  const images = await Promise.all(urls.map((url) => loadSheet(url, actions)))
  if (signal.aborted) {
    return
  }
  const state = await acquire()
  if (signal.aborted) {
    release(state, false)
    return
  }
  const { app } = state
  const imported = []
  const sources = new Map()
  for (const [i, url] of urls.entries()) {
    if (url.startsWith('blob:')) {
      const source = new ImageSource({ resource: images[i], scaleMode: 'nearest' })
      imported.push(source)
      sources.set(url, source)
    } else {
      sources.set(url, sourceFor(state, images[i]))
    }
  }
  const active = new Set(images.map((image) => image.src))
  trimSources(state, active)
  const frames = []
  const cast = new Map()
  const colours = new Map()
  let lost = false
  function destroy() {
    host.removeAttribute('data-live')
    for (const source of imported) {
      source.destroy()
    }
    for (const visual of cast.values()) {
      visual.dressed?.destroy(true)
    }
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
    const paper = plan
      ? undefined
      : crop(sources.get(art.url), art.col, art.row, art.columns, art.rows)
    const sprites = Array.from({ length: 9 }, (_, i) =>
      sheets.map((url) => crop(sources.get(url), i % 3, Math.floor(i / 3), 3, 3))
    )
    const crew = new Map(
      ['boss', 'fairy', 'maintenance'].map((kind) => [
        kind,
        [0, 1, 2].map((frame) => {
          const texture = new Texture({
            source: sources.get(crewArt(kind).url),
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
    const props = plan ? addFurniture(app.stage, objects, sources, frames) : []
    let speaker
    if (!plan && room.key !== 'boss' && room.key !== 'maintenance') {
      addPaper(-1)
    }
    for (const layer of plan ? [] : room.layout.foreground) {
      const front = addPaper(layer.depth)
      const mask = new Graphics()
        .poly(layer.outline.flatMap(([x, y]) => [(x * width) / 100, (y * height) / 100]))
        .fill(0xffffff)
      front.mask = mask
      app.stage.addChild(mask)
    }
    function actorArt(actor) {
      const group = new Container()
      const shadow = new Graphics().ellipse(0, -0.02, 0.25, 0.046).fill(0x3b2149)
      shadow.alpha = 0.31
      // The player's ring belongs on the floor. The DOM nameplate layer is in
      // front of every actor, so its rear edge used to cut through both ankles.
      if (actor === room.boss) {
        const palette = getComputedStyle(host)
        const ring = new Graphics()
        // Tessellate at the sprite's pixel resolution before scaling to room units.
        for (const [token, line] of [
          ['--yang-ink', 8],
          ['--yang-gold', 4.5]
        ]) {
          const color = palette.getPropertyValue(token).trim()
          if (color) {
            ring.ellipse(0, -9, 96, 18).stroke({ color, width: line })
          }
        }
        ring.scale.set(1 / 256)
        group.addChild(ring)
      }
      const body = new Sprite(sprites[0][0])
      body.anchor.set(0.5, 1)
      group.addChild(shadow, body)
      app.stage.addChild(group)
      return { group, body, hue: 0, revision: -1 }
    }
    function drawActor(actor, time) {
      if (!cast.has(actor)) {
        cast.set(actor, actorArt(actor))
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
      group.zIndex = actorDepth(host, room, actor) + 0.001
      group.position.set(Math.round((x * width) / 100), Math.round((y * height) / 100))
      group.scale.set(size)
      const kind = crewKind(actor)
      const textures = kind ? crew.get(kind) : sprites[actor.avatar]
      const composite = figureFrame(actor)
      if (composite) {
        if (visual.dressed?.source.resource !== composite.canvas) {
          visual.dressed?.destroy(true)
          const source = new CanvasSource({ resource: composite.canvas, scaleMode: 'nearest' })
          visual.dressed = new Texture({ source })
          visual.revision = -1
        }
        if (visual.revision !== composite.revision) {
          visual.dressed.source.update()
          visual.revision = composite.revision
        }
      }
      const pose = composite ? null : actions.pose(actor)
      const texture = composite
        ? visual.dressed
        : pose
          ? actionTexture(pose)
          : textures?.[wingFrame(actor, time, room.quiet)]
      body.visible = !!texture
      if (!texture) {
        return
      }
      body.texture = texture
      const scale = 1 / body.texture.height
      const flip = !composite && (pose ? facing(actor) : flipped(actor, facing(actor)))
      body.scale.set(flip ? -scale : scale, scale)
      body.y = composite
        ? 0
        : 0.025 - (walking && !room.quiet ? 0.026 * Math.abs(Math.sin(actor.walking * 0.62)) : 0)
      if (actor.visitor === 'knock' && !room.quiet) {
        body.y -= Math.abs(Math.sin(Math.min(1, (time - actor.since) / 0.62) * Math.PI * 2)) * 0.032
      }
      if (airborne) {
        // The guest's foot anchor is the front edge of the sofa. Folded wings
        // rest on the cushion above it, without the flying bob.
        body.y -= actor.visitPose
          ? actor.visitPose === 'rise'
            ? 0.41
            : 0.33
          : 0.13 + (room.quiet ? 0 : Math.sin(time * 3.5 + actor.phase) * 0.057)
      }
    }
    function draw() {
      if (lost) {
        return
      }
      if (speaker !== room.chat) {
        speaker = room.chat
        for (const { layer, sprite } of props) {
          sprite.alpha = propOpacity(layer, room)
        }
      }
      for (const [actor, visual] of cast) {
        if (actor !== room.boss && room.people.get(actor.person?.id) !== actor) {
          visual.group.destroy({ children: true })
          visual.dressed?.destroy(true)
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
