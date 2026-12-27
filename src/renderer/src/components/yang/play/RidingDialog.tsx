import { useState, type RefObject } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useBuilding } from '../building/preferences'
import { badgeName } from '../company/badges'
import { GameArt } from '../illustration'
import { MotorArt, motorArt } from '../motor'
import { MotorInlay } from '../motor/Inlay'
import { Face } from './Encounter'
import { ridingCollection } from './riding'
import type { Actor } from './cast'
import type { PlayRoomProps } from './types'
import './riding.css'

export function useRiding(source: PlayRoomProps) {
  const { motorDisplay } = useBuilding()
  const displayed = motorDisplay && source.roomKey === 'boss' && !source.rehearsal
  const [opened, setOpened] = useState(false)
  if (opened && (!displayed || source.paused)) {
    setOpened(false)
  }
  const data = displayed
    ? {
        ...source,
        items: [...(source.items ?? []), ridingCollection],
        paused: opened || source.paused,
        onAction: (id: string) => {
          if (id === ridingCollection.id) {
            setOpened(true)
          } else {
            source.onAction(id)
          }
        }
      }
    : source
  return { data, displayed, opened, close: () => setOpened(false) }
}

export function MotorBackdrop({
  maintenance,
  displayed
}: {
  maintenance: boolean
  displayed: boolean
}) {
  if (!displayed && !maintenance) {
    return null
  }
  const [x, y, w, h] = ridingCollection.zone
  return (
    <div className="yp-motor-backdrop" aria-hidden>
      {maintenance ? (
        <MotorInlay scene="maintenance" />
      ) : (
        <MotorArt
          part="display"
          width={`${w}%`}
          style={{ left: `${x}%`, top: `${y}%`, height: `${h}%` }}
        />
      )}
    </div>
  )
}

const pieces = [
  {
    part: 'bike',
    name: '杜卡迪 SFV4',
    detail: '金色前叉',
    focus: '15% 46%',
    line: '你第一眼看的是车灯，还是那对金叉？',
    closer: '我看金叉。太阳一照，准是它先亮。'
  },
  {
    part: 'helmet',
    name: 'SHOEI X-15',
    detail: '九代红蚂蚁',
    focus: '66% 42%',
    line: '盔上这一道红，跟车身配得真好。',
    closer: '刚才隔着桌子看，还没看见这些细纹呢。'
  },
  {
    part: 'suit',
    name: '黑色骑行服',
    detail: '肩甲与红色拼接',
    focus: '16% 5%',
    line: '站远点看，胸口那两道红像不像车灯？',
    closer: '连肩上也藏了一点车身的红。'
  }
] as const

type CloseupProps = {
  stage: RefObject<HTMLDivElement | null>
  companion?: Actor
  quiet: boolean
  onClose: () => void
  onPerson: PlayRoomProps['onPerson']
}

export function RidingDialog({ stage, companion, quiet, onClose, onPerson }: CloseupProps) {
  const [index, setIndex] = useState(0)
  const [near, setNear] = useState(false)
  function turn(to: number) {
    setIndex((to + pieces.length) % pieces.length)
    setNear(false)
  }
  const item = pieces[index]
  const [, , w, h] = motorArt(item.part).rect
  const person = companion?.person
  const hint = near ? '看全貌' : `细看${item.detail}`
  return (
    <Dialog open onOpenChange={(value) => !value && onClose()}>
      <DialogContent
        showCloseButton={false}
        size="flush"
        surface="yang-riding"
        data-quiet={quiet}
        onCloseAutoFocus={(event) => {
          const bike = stage.current?.querySelector<HTMLButtonElement>('[data-collection="motor"]')
          if (bike && !bike.closest('[inert]') && document.activeElement === document.body) {
            event.preventDefault()
            bike.focus({ preventScroll: true })
          }
        }}
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey) {
            return
          }
          if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault()
            event.stopPropagation()
            turn(index + (event.key === 'ArrowRight' ? 1 : -1))
          }
        }}
      >
        <header>
          <DialogTitle aria-live="polite">{item.name}</DialogTitle>
          <DialogDescription>{item.detail}</DialogDescription>
          <button
            type="button"
            aria-label="放回收藏，返回房间"
            className="ga-press"
            onClick={onClose}
          >
            <GameArt name="close" size="2rem" />
          </button>
        </header>
        <button
          type="button"
          className="yp-inspect"
          aria-label={hint}
          aria-pressed={near}
          onClick={() => setNear(!near)}
        >
          <MotorArt
            part={item.part}
            width="100%"
            style={{ aspectRatio: `${w}/${h}`, transformOrigin: item.focus }}
          />
          <span>
            <GameArt name="search" size="1.2rem" />
            {hint}
          </span>
        </button>
        <div className="yp-shelf" role="group" aria-label="翻看骑行收藏，左右键可切换">
          {pieces.map(({ part, name }, i) => (
            <button
              type="button"
              key={part}
              aria-label={name}
              title={name}
              className={i === index ? 'ga-button' : 'ga-slot'}
              aria-pressed={i === index}
              onClick={() => turn(i)}
            >
              <MotorArt part={part} width="100%" />
            </button>
          ))}
        </div>
        {companion && person && (
          <button
            type="button"
            className="ga-scroll yp-rider-aside"
            aria-label={`找${badgeName(person)}聊聊`}
            onClick={() => {
              onClose()
              onPerson(person.id)
            }}
          >
            <Face actor={companion} mood={near ? 'happy' : 'speak'} />
            <span>
              <strong>{badgeName(person)}</strong>
              <span>{near ? item.closer : item.line}</span>
            </span>
            <span>
              <GameArt name="chat" size="1.4rem" />
              聊聊
            </span>
          </button>
        )}
      </DialogContent>
    </Dialog>
  )
}
