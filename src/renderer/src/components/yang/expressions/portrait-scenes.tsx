import { Badge } from '../growth/Badge'
import { useState } from 'react'
import GrowthPortrait, { officeFaces } from '../growth/Portrait'
import type { Growth } from '../growth/profile'
import { costumeFor } from '../growth/wardrobe'
import { useLifePreferences } from '../life/preferences'
import { Locker } from '../growth/Locker'
import { PlayRoom } from '../play'
import { People } from '../cube/Contacts'
import { fixtureCube } from '../workshop/workshop-fixtures'
import { liveLayout } from '../space/layout'
import { card, samples } from './portrait-samples'

export const routes = { onPerson: () => {}, onCompany: () => {}, onTools: () => {} }

export const dialogueCast = [
  {
    id: 'sample-pen',
    name: '小禾',
    nativeName: '纸笔',
    department: '设计',
    avatar: 10,
    accessory: 'leaf' as const,
    mood: '比色卡',
    status: 'idle',
    aside: '先留两张色样，明早对着日光看。'
  },
  {
    id: 'sample-ribbon',
    name: '小禾',
    nativeName: '丝带',
    department: '设计',
    avatar: 11,
    stand: [42, 59] as const,
    status: 'busy',
    activity: '看云发呆'
  },
  {
    id: 'sample-blue',
    name: '蓝莓',
    department: '设计',
    avatar: 1,
    stand: [47, 67] as const,
    mood: '描云边',
    status: 'idle'
  },
  {
    id: 'sample-aqua',
    name: '小青',
    department: '设计',
    avatar: 9,
    stand: [49, 82] as const,
    seatId: 'trial',
    status: 'busy',
    activity: '比色卡',
    uniform: {
      role: 1,
      maintenance: false,
      hue: 0,
      duty: 'design' as const,
      parts: { prop: 'design' }
    }
  }
]

const visits = [
  card('sample-pen', '小禾', '设计', 10, {
    uniform: {
      original: 10,
      role: 1,
      maintenance: false,
      hue: 0,
      duty: 'design',
      parts: {
        coat: 'coat8',
        fabric: 'ink',
        hair: 'hair9',
        glasses: 'square',
        skin: 'pearl',
        prop: 'design'
      }
    },
    accessory: 'leaf',
    mood: '描云边'
  }),
  card('sample-pen', '小禾', '设计', 10, {
    uniform: {
      original: 10,
      role: 1,
      maintenance: false,
      hue: 0,
      duty: 'design',
      parts: { coat: 'coat5', hair: 'hair6', glasses: 'none', skin: 'chestnut', prop: 'book' }
    },
    accessory: 'moon',
    mood: '看样书'
  }),
  samples[3],
  samples[4]
]

export function Visit() {
  const [index, select] = useState(0)
  const [surface, show] = useState('room')
  const person = visits[index]
  const cube = fixtureCube([], (to) => {
    if (to === 'growth') {
      show('badge')
    }
  })
  const roster = { ...cube, growth: new Map([[person.id, person]]) }
  return (
    <div className="yo-paper">
      <nav className="flex gap-4 p-1">
        {['色卡', '样书', '精灵', '常服'].map((name, n) => (
          <button key={name} aria-pressed={index === n} onClick={() => select(n)}>
            {name}
          </button>
        ))}
        <button onClick={() => show('room')}>回房间</button>
        <button onClick={() => show('phone')}>手机通讯录</button>
      </nav>
      {surface === 'room' ? (
        <div style={{ height: 570, position: 'relative' }}>
          <PlayRoom
            key={index}
            roomKey="design"
            rehearsal
            people={[
              {
                id: person.id,
                name: person.name,
                department: person.department,
                avatar: person.avatar,
                uniform: person.uniform,
                accessory: person.accessory,
                fairy: person.temporary,
                status: person.status,
                mood: person.mood
              }
            ]}
            onAction={() => {}}
            onBubble={() => {}}
            onExit={() => {}}
            onPerson={() => {}}
            onProfile={() => show('badge')}
          />
        </div>
      ) : (
        <div className="yang-growth mx-auto max-w-full p-2" style={{ width: 360 }}>
          {surface === 'phone' ? (
            <People cube={roster} query="" write={() => {}} />
          ) : (
            <Badge card={person} {...routes} />
          )}
        </div>
      )}
    </div>
  )
}

const lounge = liveLayout(
  { id: 'sample-lounge', key: 'boss' },
  {
    version: 1,
    revision: 0,
    floors: [],
    offices: [],
    moves: [],
    rooms: [],
    storage: []
  }
)

export function Delivery() {
  const [guest, welcome] = useState<Growth>()
  const [done, accept] = useState(false)
  const kind = guest === visits[1] ? 'request' : 'delivery'
  return (
    <div className="yo-paper">
      <nav className="flex gap-4 p-1">
        {visits.map((p, index) => (
          <button
            key={index}
            onClick={() => {
              welcome(p)
              accept(false)
            }}
          >
            {['递件', '来信', '精灵', '常服'][index]}
          </button>
        ))}
        {done && <output>已收</output>}
      </nav>
      <div style={{ height: 570, position: 'relative' }}>
        <PlayRoom
          roomKey="boss"
          space={lounge}
          rehearsal
          people={
            guest && !done
              ? [
                  {
                    id: guest.id,
                    name: guest.name,
                    department: guest.department,
                    avatar: guest.avatar,
                    uniform: guest.uniform,
                    accessory: guest.accessory,
                    fairy: guest.temporary,
                    visitor: true,
                    status: guest.status,
                    bubble: kind === 'request' ? '请看看这封信' : '带来了新稿',
                    handoff: { kind, id: 'sample-letter' }
                  }
                ]
              : []
          }
          onAction={() => {}}
          onBubble={() => accept(true)}
          onExit={() => {}}
          onPerson={() => {}}
        />
      </div>
    </div>
  )
}

export function PinWalk() {
  const [touched, setTouched] = useState(false)
  const prefs = useLifePreferences()
  const saved = costumeFor(prefs, 'sample-pen')
  const wearer = card('sample-pen', '小禾', '设计', saved?.avatar ?? 10, {
    departmentId: 'design',
    accessory: saved?.accessory ?? 'none',
    uniform: {
      original: 10,
      role: 1,
      parts: saved?.parts,
      maintenance: false,
      hue: 0,
      duty: 'design'
    }
  })
  const faces = officeFaces([wearer], () => wearer)
  return (
    <div className="yo-paper yang-growth grid grid-cols-[368px_1fr] items-start gap-2 p-2">
      <Locker card={wearer} />
      <section className="grid gap-2">
        <div className="flex items-center gap-5">
          <GrowthPortrait
            person={wearer}
            growth={wearer}
            large
            className="size-40"
            pin={{ label: '查看胸针', open: () => setTouched(true) }}
          />
          <GrowthPortrait person={wearer} growth={wearer} className="size-11" />
          {faces.get(wearer.id)?.portrait('size-10')}
          <output>{touched ? '看过胸针' : '工牌、手机和聊天栏'}</output>
        </div>
        <div style={{ height: 448, position: 'relative' }}>
          <PlayRoom
            roomKey="design"
            rehearsal
            people={[
              {
                ...dialogueCast[0],
                avatar: wearer.avatar,
                uniform: wearer.uniform,
                accessory: wearer.accessory
              }
            ]}
            onAction={() => {}}
            onBubble={() => {}}
            onExit={() => {}}
            onPerson={() => {}}
          />
        </div>
      </section>
    </div>
  )
}
