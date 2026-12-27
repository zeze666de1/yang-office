import { defineFixture } from '../../../component-fixtures/component-fixture'
import { Badge } from '../growth/Badge'
import { useState } from 'react'
import GrowthPortrait from '../growth/Portrait'
import { outfitCount } from '../growth/wardrobe'
import { Visit, Delivery, PinWalk, routes, dialogueCast } from './portrait-scenes'
import { HireLook, HireLookPreview, commitHireLook, type HireDraft } from './HireLook'
import { Locker } from '../growth/Locker'
import { PlayRoom } from '../play'
import { card, samples } from './portrait-samples'
import '../office.css'
import '../growth/growth.css'

function DressingRoom() {
  return (
    <div className="yo-paper yang-growth p-2">
      <Locker card={samples[0]} />
    </div>
  )
}

export const dressing = defineFixture({
  width: 390,
  store: { activeOrcaProfileId: 'atelier-proof' },
  render: () => <DressingRoom />
})

export const castRoom = defineFixture({
  width: 860,
  store: { activeOrcaProfileId: 'atelier-room-proof' },
  render: () => (
    <div className="yo-paper" style={{ height: 560, position: 'relative' }}>
      <PlayRoom
        roomKey="design"
        rehearsal
        people={[
          {
            id: 'fitting-left',
            name: '小禾',
            department: '设计',
            activity: '描云边',
            avatar: 1,
            stand: [19, 66],
            uniform: { role: 1, maintenance: false, hue: 0, duty: 'design' }
          },
          {
            id: 'fitting-manager',
            name: '阿栗',
            department: '总办',
            status: 'busy',
            avatar: 4,
            stand: [45, 61],
            activity: '翻手册',
            uniform: { role: 4, maintenance: false, hue: 0, duty: 'flag' }
          },
          {
            id: 'fitting-right',
            name: '小禾',
            department: '工务',
            avatar: 3,
            stand: [76, 69],
            status: 'working',
            activity: '拧螺丝',
            uniform: { role: 9, maintenance: true, hue: 0, duty: 'tool' }
          }
        ]}
        onAction={() => {}}
        onBubble={() => {}}
        onExit={() => {}}
        onPerson={() => {}}
      />
    </div>
  )
})

export const reactions = defineFixture({
  width: 1100,
  store: { activeOrcaProfileId: 'atelier-reactions' },
  render: () => (
    <div className="yo-paper" style={{ height: 700, position: 'relative' }}>
      <PlayRoom
        roomKey="design"
        rehearsal
        people={dialogueCast}
        onAction={() => {}}
        onBubble={() => {}}
        onExit={() => {}}
        onPerson={() => {}}
        onProfile={() => {}}
      />
    </div>
  )
})

// Keep the same conversation, face and camera while changing one part at a time.
function DialogueLight() {
  const [glasses, changeGlasses] = useState(true)
  const [dark, changeSkin] = useState(false)
  const [seated, sit] = useState(false)
  const [fairy, visit] = useState(false)
  const colleague = {
    ...dialogueCast[0],
    seatId: seated ? 'sample-desk' : undefined,
    stand: seated ? ([24.5, 47] as const) : undefined,
    uniform: {
      role: 1,
      maintenance: false,
      hue: 0,
      duty: 'design' as const,
      parts: { glasses: glasses ? 'square' : 'none', skin: dark ? 'chestnut' : 'pearl' }
    }
  }
  const guest = { ...dialogueCast[0], name: '咔哒', id: 'sample-fairy', fairy: true }
  return (
    <div className="yo-paper">
      <div className="flex gap-3">
        <button aria-pressed={glasses} onClick={() => changeGlasses(!glasses)}>
          眼镜
        </button>
        <button aria-pressed={dark} onClick={() => changeSkin(!dark)}>
          肤色
        </button>
        <button aria-pressed={seated} onClick={() => sit(!seated)}>
          座位
        </button>
        <button aria-pressed={fairy} onClick={() => visit(!fairy)}>
          临时精灵
        </button>
      </div>
      <div style={{ height: 670, position: 'relative' }}>
        <PlayRoom
          key={fairy ? 'guest' : seated ? 'desk' : 'floor'}
          roomKey="design"
          rehearsal
          people={[fairy ? guest : colleague]}
          onAction={() => {}}
          onBubble={() => {}}
          onExit={() => {}}
          onPerson={() => {}}
          onProfile={() => {}}
        />
      </div>
    </div>
  )
}

export const dialogueLight = defineFixture({
  width: 1100,
  store: { activeOrcaProfileId: 'atelier-light' },
  render: () => <DialogueLight />
})

// A single identity goes through all three real surfaces, in particular the
// transition between the approaching pair and the two speaking portraits.
export const visit = defineFixture({
  width: 1000,
  store: { activeOrcaProfileId: 'atelier-visit' },
  render: () => <Visit />
})

export const delivery = defineFixture({
  width: 1000,
  store: { activeOrcaProfileId: 'atelier-delivery' },
  render: () => <Delivery />
})

export const pinWalk = defineFixture({
  width: 1080,
  store: { activeOrcaProfileId: 'atelier-pin-proof' },
  render: () => <PinWalk />
})

const fittingPair = [
  card('sample-pen', '小禾', '品牌与空间', 10, {
    departmentId: 'design',
    uniform: { original: 10, role: 1, maintenance: false, hue: 0, duty: 'design' }
  }),
  card('sample-book', '小卷', '知识与标准', 6, {
    departmentId: 'km',
    uniform: { original: 6, role: 6, maintenance: false, hue: 0, duty: 'book' }
  })
]

export const sharing = defineFixture({
  width: 806,
  store: { activeOrcaProfileId: 'atelier-sharing-proof' },
  render: () => (
    <div className="yo-paper yang-growth grid grid-cols-2 gap-4">
      {fittingPair.map((person) => (
        <section key={person.id} aria-label={person.name} className="min-w-0">
          <div className="flex items-center gap-2">
            <GrowthPortrait person={person} growth={person} large className="size-20" />
            <strong>
              {person.name} · {person.department}
            </strong>
          </div>
          <Locker card={person} />
        </section>
      ))}
    </div>
  )
})

function SwapWearer() {
  const [who, select] = useState(0)
  return (
    <div className="yo-paper yang-growth p-2">
      {fittingPair.map((person, i) => (
        <button
          key={person.id}
          className="px-3 py-1"
          aria-pressed={who === i}
          onClick={() => select(i)}
        >
          {person.name}
        </button>
      ))}
      <Locker card={fittingPair[who]} />
    </div>
  )
}

export const swap = defineFixture({
  width: 386,
  store: { activeOrcaProfileId: 'atelier-sharing-proof' },
  render: () => <SwapWearer />
})

function FirstLook() {
  const [draft, setDraft] = useState<HireDraft>()
  const [result, setResult] = useState('')
  const name = '品牌与空间总监'
  return (
    <div className="bg-card text-card-foreground p-4">
      <div className="flex items-center gap-2">
        <HireLookPreview name={name} draft={draft} />
        <span>{name}</span>
      </div>
      <HireLook name={name} draft={draft} onChange={setDraft} />
      <button type="button" onClick={() => setDraft(undefined)}>
        放弃试穿
      </button>
      <button
        type="button"
        className="ml-6"
        onClick={() => {
          const ok = commitHireLook(
            { id: 'sample-created', hostId: 'local', avatar: null },
            draft,
            'atelier-hire-proof'
          )
          setResult(ok ? '合成档保存' : '没有写入')
        }}
      >
        模拟创建成功
      </button>
      <output>{result}</output>
    </div>
  )
}

export const hire = defineFixture({
  width: 485,
  store: { activeOrcaProfileId: 'atelier-hire-proof' },
  render: () => <FirstLook />
})

export const badges = defineFixture({
  width: 988,
  render: () => (
    <div className="yo-paper yang-growth grid grid-cols-3 items-start gap-2 p-2">
      {samples.map((p) => (
        <Badge key={p.id} card={p} {...routes} />
      ))}
      <div className="grid gap-2">
        {samples.map((p) => (
          <div key={p.id} className="flex items-end justify-around gap-2">
            <GrowthPortrait person={p} growth={p} className="size-7" />
            <GrowthPortrait person={p} growth={p} className="size-10" />
            <GrowthPortrait person={p} growth={p} className="size-12" />
            <GrowthPortrait person={p} growth={p} className="size-16" visitor />
          </div>
        ))}
      </div>
    </div>
  )
})

export const narrow = defineFixture({
  width: 336,
  render: () => (
    <div className="yo-paper yang-growth grid gap-3 p-2">
      <div className="yang-grow-book">
        <Badge card={samples[3]} {...routes} />
      </div>
      <div className="yang-grow-book">
        <Badge card={samples[1]} {...routes} />
      </div>
      <div className="grid grid-cols-3 justify-items-center gap-2">
        {Array.from({ length: outfitCount }, (_, avatar) => (
          <GrowthPortrait
            key={avatar}
            person={samples[3]}
            growth={{ ...samples[3], temporary: false, avatar }}
            large
            className="size-20"
          />
        ))}
      </div>
    </div>
  )
})

export const pair = defineFixture({
  width: 650,
  render: () => (
    <div className="yo-paper yang-growth p-2">
      <div className="yang-grow-pair">
        <Badge card={samples[0]} compact {...routes} />
        <Badge card={samples[2]} compact {...routes} />
      </div>
    </div>
  )
})
