import { useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { GameArt } from '../illustration'
import { roomFor } from '../space'
import type { Navigate } from '../building/places'
import { Palette } from './Palette'
import { PieceTools } from './PieceTools'
import { pieceName, RoomBoard } from './RoomBoard'
import type { StudioProps } from './StudioHost'
import { pieceTarget } from './targets'
import { useArrangement } from './use-arrangement'

type Props = StudioProps & { instanceId?: string; close: () => void }

export default function LayoutStudio({ place, places, people, instanceId, close, go }: Props) {
  const [{ id, reveal }, pick] = useState({ id: instanceId, reveal: true })
  function choose(id?: string, reveal = true) {
    pick({ id, reveal })
  }
  const [location, moveTo] = useState(place.id)
  const [leaving, confirm] = useState(false)
  const state = useArrangement()
  const { stage, view, live, dirty, history, step, stale, report, restore } = state
  const current = places.find((p) => p.id === location) ?? place
  const plan = roomFor(current, view)
  const saved = live.rooms.find((r) => r.id === current.id)
  const selected = plan.pieces.find((p) => p.instanceId === id)
  // An untouched room already has furniture. A newly staged piece has no live counterpart yet.
  const piece =
    selected &&
    (saved ?? roomFor(current, live)).pieces.find(
      (p) => p.instanceId === selected.instanceId && p.kindId === selected.kindId
    )
  const target = piece && pieceTarget(current, piece, pieceName(piece.kindId), live.revision)
  const ready = dirty && !stale
  function exit() {
    if (dirty) {
      confirm(true)
    } else {
      close()
    }
  }
  function save() {
    state.save()
    confirm(false)
  }
  const visit: Navigate = (action, target) => {
    close()
    go(action, target)
  }
  return (
    <Dialog open onOpenChange={(open) => !open && exit()}>
      <DialogContent
        surface="yang-paper"
        data-yo-portal="studio"
        data-studio="layout"
        onEscapeKeyDown={(event) => {
          if (leaving || selected) {
            event.preventDefault()
            if (leaving) {
              confirm(false)
            } else {
              choose(undefined)
            }
          }
        }}
        onKeyDown={(event) => {
          if (
            !(event.ctrlKey || event.metaKey) ||
            event.nativeEvent.isComposing ||
            (event.target instanceof Element &&
              event.target.closest('input,textarea,[contenteditable]'))
          ) {
            return
          }
          const key = event.key.toLowerCase()
          if (key === 'z' || key === 'y') {
            event.preventDefault()
            step(key === 'y' || event.shiftKey ? 1 : -1)
          }
        }}
      >
        <DialogHeader>
          <GameArt name="build" size={39} />
          <DialogTitle>布置 · {current.title}</DialogTitle>
          <DialogDescription>
            {saved
              ? '拖动家具，或选中后用方向键挪动。'
              : '这是可布置的新内景，保存才会替换原房间。'}
          </DialogDescription>
        </DialogHeader>
        <div className="ys-layout scrollbar-sleek">
          <main className="ys-scene">
            <RoomBoard plan={plan} selected={selected} choose={choose} stage={stage} />
            {selected ? (
              <PieceTools
                place={current}
                places={places}
                people={people}
                piece={selected}
                reveal={reveal}
                original={target}
                visit={dirty || stale || leaving ? undefined : visit}
                view={view}
                stage={stage}
                report={report}
                moveTo={moveTo}
              />
            ) : (
              <p>点右边的家具试摆，点图中的原件调整。按 Esc 取消选择。</p>
            )}
          </main>
          <Palette
            plan={plan}
            title={current.title}
            selected={selected}
            original={target}
            view={view}
            stage={stage}
            choose={choose}
            report={report}
          />
        </div>
        <footer className="ys-foot">
          {stale ? (
            <>
              <span role="alert">房间已有新布置，旧草稿不能覆盖它。</span>
              <Button size="sm" variant="outline" onClick={state.discard}>
                看新布置
              </Button>
              <Button size="sm" variant="outline" onClick={close}>
                放弃草稿
              </Button>
            </>
          ) : leaving ? (
            <>
              <strong>保留这次布置吗？</strong>
              <Button variant="outline" size="sm" onClick={() => confirm(false)}>
                继续摆
              </Button>
              <Button variant="outline" size="sm" onClick={close}>
                放弃草稿
              </Button>
              <Button size="sm" onClick={save}>
                保存
              </Button>
            </>
          ) : (
            <>
              <p role={state.error ? 'alert' : 'status'}>
                {state.error || state.status || `共 ${plan.pieces.length} 件`}
              </p>
              <div className="ys-row">
                {dirty || state.canRedo ? (
                  <>
                    <Button size="sm" variant="outline" disabled={!dirty} onClick={() => step(-1)}>
                      <GameArt name="back" size={19} />
                      撤销
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={!state.canRedo}
                      onClick={() => step(1)}
                    >
                      重做
                    </Button>
                  </>
                ) : (
                  <>
                    {history.canUndo && (
                      <Button size="sm" variant="outline" onClick={() => restore(-1)}>
                        撤销上次保存
                      </Button>
                    )}
                    {history.canRedo && (
                      <Button size="sm" variant="outline" onClick={() => restore(1)}>
                        恢复上次保存
                      </Button>
                    )}
                  </>
                )}
                <Button size="sm" variant="outline" onClick={exit}>
                  {dirty ? '取消' : '回房间'}
                </Button>
                <Button size="sm" disabled={!ready} onClick={save}>
                  <GameArt name="check" size={19} />
                  保存布置
                </Button>
              </div>
            </>
          )}
        </footer>
      </DialogContent>
    </Dialog>
  )
}
