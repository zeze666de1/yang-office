import { toast } from 'sonner'
import { roomLayout, roomArt } from '../rooms/catalog'
import { arrange, tickPerson, occupied, availableSpeech, settle } from './staff'
import { createFloor } from './floor'
import { screenOf, type RoomScreen } from './screen'
import { furniture } from './furniture'
import { finish, makeActor, move, readPosition, savePosition, step, stop, type Actor } from './cast'
import type { Foot, PlayPerson, PlayRoomProps } from './types'
import { applyFocus, movedItem, sameScene } from './inputs'
import { arrive, stillHere, type Action } from './blocking'

export class Room {
  readonly key: string
  readonly id: string
  readonly layout
  readonly art
  readonly floor
  readonly boss: Actor
  readonly people = new Map<string, Actor>()
  fixtures
  private props: PlayRoomProps
  private ready = false
  private screen?: RoomScreen
  private listeners = new Set<() => void>()
  private delay = 0
  private nextAside = 1.4
  private turn = 0
  private pending?: Action
  muted: (id: string) => boolean = () => false
  time = 0
  quiet = false
  paused = false
  hovered?: string
  speech?: string
  chat?: string
  reply = false
  hold?: number
  destination?: Foot

  constructor(props: PlayRoomProps) {
    this.key = props.roomKey
    this.id = props.roomId ?? this.key
    this.props = props
    this.art = roomArt(this.key)
    this.layout = roomLayout(this.key)
    this.floor = createFloor(this.layout)
    this.fixtures = furniture(this.layout, props.items)
    const restored = props.rehearsal ? undefined : readPosition(this.id, this.floor)
    this.boss = makeActor(restored?.foot ?? this.floor.spawn)
    this.boss.flipped = restored?.flipped ?? false
    this.pending = { kind: 'entry' }
    if (restored) {
      this.delay = 0.34
    } else {
      move(this.boss, [this.layout.spawn[0], this.layout.spawn[1] - 12], this.floor)
    }
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  snapshot = (): RoomScreen => (this.screen ??= screenOf(this))

  refresh() {
    this.screen = undefined
    this.listeners.forEach((listener) => listener())
  }

  get action() {
    return this.pending
  }

  get target() {
    const p = this.pending
    return p && (p.kind === 'talk' || p.kind === 'aside' || p.kind === 'handoff') ? p.id : this.chat
  }

  hover(id?: string) {
    this.hovered = id
  }

  get visitor() {
    return [...this.people.values()].find(
      (actor) => actor.visitor === 'knock' || actor.visitor === 'enter'
    )
  }

  sync(props: PlayRoomProps, quiet: boolean, muted: (id: string) => boolean) {
    const previous = this.props
    this.props = props
    if (this.ready && this.muted === muted && this.quiet === quiet && sameScene(previous, props)) {
      return
    }
    this.ready = true
    this.quiet = quiet
    this.muted = muted
    // Phone and lift only suspend the scene. The checks below still retire stale targets.
    this.paused = !!props.paused
    this.fixtures = furniture(this.layout, props.items)
    const incoming = arrange(this, props.people)
    const current = this.pending
    if (
      (this.target && !incoming.has(this.target)) ||
      (current?.kind === 'handoff' && !stillHere(current, incoming.get(current.id))) ||
      (current?.kind === 'item' && !this.fixtures.some((s) => s.id === current.id))
    ) {
      this.cancel()
      if (current?.kind === 'handoff') {
        toast.info('来件有变动，请重新查看。')
      } else if (current?.kind === 'item') {
        toast.info('这件物品已不在原位。')
      }
    }
    if (this.speech && !availableSpeech(this).includes(this.speech)) {
      this.speech = undefined
    }
    if (this.chat && !availableSpeech(this).includes(this.chat)) {
      this.cancel()
    }
    if (!this.paused) {
      applyFocus(this, props.focus)
      const moved = movedItem(this)
      if (moved) {
        this.pending = undefined
        this.use(moved.id)
      }
      if (this.quiet) {
        this.speech = undefined
        this.skip()
      }
    }
    this.refresh()
  }

  remember() {
    const kind = this.pending?.kind
    if (!this.props.rehearsal && kind && kind !== 'entry' && kind !== 'exit') {
      savePosition(this.id, this.boss)
    }
  }

  cancel() {
    this.remember()
    stop(this.boss)
    this.pending = undefined
    this.chat = undefined
    this.hold = undefined
    this.destination = undefined
    this.delay = 0
    this.refresh()
  }

  private go(action: Action, target: Foot) {
    if (this.paused) {
      return
    }
    const old = this.pending
    if ('id' in action && old && 'id' in old && action.kind === old.kind && old.id === action.id) {
      this.skip()
      return
    }
    this.pending = action
    this.chat = undefined
    this.speech = undefined
    this.nextAside = this.time + 6
    this.reply = false
    this.hold = undefined
    this.delay = 0
    move(this.boss, target, this.floor, occupied(this))
    this.destination = this.boss.path.at(-1)
    if (this.quiet) {
      this.skip()
    } else if (!this.destination) {
      this.arrive()
    }
    this.refresh()
  }

  walk(target: Foot) {
    this.go({ kind: 'walk' }, this.floor.place(target, occupied(this), 9))
  }

  exit() {
    this.go({ kind: 'exit' }, this.floor.spawn)
  }

  use(id: string) {
    const item = this.fixtures.find((s) => s.id === id)
    if (item) {
      const target = this.floor.place(item.stand, occupied(this), 9)
      this.go({ kind: 'item', id, stand: item.stand }, target)
    }
  }

  meet(id: string, chat = false, handoff?: PlayPerson['handoff']) {
    const actor = this.people.get(id)
    if (!actor || this.paused || actor.visitor === 'leave') {
      return
    }
    if (actor.visitor === 'knock' || actor.visitor === 'enter') {
      actor.visitor = 'present'
    }
    stop(actor)
    actor.wait = 4
    const spot =
      actor.desk === this.layout.chair
        ? this.layout.interactions[0].stand
        : this.floor.beside(
            actor.foot,
            this.boss.foot,
            occupied(this, actor),
            actor.person?.fairy ? 11 : 14
          )
    this.go(
      handoff ? { kind: 'handoff', id, record: handoff } : { kind: chat ? 'aside' : 'talk', id },
      spot
    )
  }

  handleBubble(id: string) {
    const p = this.people.get(id)?.person
    if (!p?.bubble?.trim() || this.paused) {
      return
    }
    if (p.handoff) {
      this.meet(id, false, p.handoff)
      return
    }
    this.cancel()
    this.props.onBubble(id)
  }

  respond() {
    this.reply = true
    this.refresh()
  }

  skip() {
    if (this.paused) {
      return
    }
    settle(this)
    finish(this.boss)
    if (this.pending) {
      arrive(this, this.pending)
      this.complete()
    }
    this.refresh()
  }

  private arrive() {
    this.destination = undefined
    this.delay = this.pending ? arrive(this, this.pending) : 0
    if (this.delay > 0) {
      this.hold = this.time
      this.refresh()
    } else {
      this.complete()
    }
  }

  private complete() {
    const action = this.pending
    this.remember()
    this.pending = undefined
    this.destination = undefined
    this.delay = 0
    if (action?.kind === 'aside' && availableSpeech(this).includes(action.id)) {
      this.chat = action.id
    }
    this.hold = undefined
    this.refresh()
    if (action?.kind === 'exit') {
      this.props.onExit()
    } else if (action?.kind === 'item' && this.fixtures.some((s) => s.id === action.id)) {
      this.props.onAction(action.id)
    } else if (action?.kind === 'talk' && this.people.get(action.id)?.person) {
      this.props.onPerson(action.id)
    } else if (
      action?.kind === 'handoff' &&
      stillHere(action, this.people.get(action.id)?.person)
    ) {
      this.props.onBubble(action.id)
    }
  }

  tick(dt: number) {
    if (this.paused || this.quiet) {
      return
    }
    this.time += dt
    if (this.delay > 0) {
      this.delay -= dt
      if (this.delay <= 0) {
        this.complete()
      }
    } else if (this.boss.path.length) {
      step(this.boss, dt, 48)
      if (!this.boss.path.length) {
        this.arrive()
      }
    }
    for (const [id, actor] of this.people) {
      tickPerson(this, id, actor, dt)
    }
    if (
      this.time >= this.nextAside &&
      !this.chat &&
      !this.pending &&
      (!this.speech || this.speech !== this.hovered)
    ) {
      const eligible = availableSpeech(this)
      this.speech =
        this.speech || !eligible.length ? undefined : eligible[this.turn++ % eligible.length]
      this.nextAside = this.time + (this.speech ? 5 : 6.5)
      this.refresh()
    }
  }
}
