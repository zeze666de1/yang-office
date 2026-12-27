import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  assetTargetFor,
  useOfficeAssets,
  type AssetLibrary,
  type AssetPreview,
  type AssetRef,
  type AssetTarget
} from '../assets'
import { GameArt } from '../illustration'
import { LayerPass } from '../rooms/RoomLayers'
import { roomLayers, type RoomLayer } from '../rooms/modules'
import { currentSpace, spaceHistory, type RoomPlan } from '../space'
import type { WorkTarget } from '../works'
import { findPiece } from '../works/site'

const scopeLabels = {
  private: '这件专用',
  shared: '已共用',
  borrowed: '来自共用',
  public: '原有通用'
}

function matches(ref: AssetRef, other?: AssetRef) {
  return (
    ref.packId === other?.packId && ref.partId === other.partId && ref.version === other.version
  )
}

function choiceList(library: AssetLibrary, destination: AssetTarget, revision: number) {
  const current = library.frame(destination)
  return {
    revision,
    current,
    stopped: current?.state === 'adopted' && library.access(destination, current.ref) === 'denied',
    parts: library.list(undefined, destination).flatMap((part) => {
      const scope = library.access(destination, part)
      return scope === 'denied' ? [] : [{ part, scope }]
    })
  }
}

type Props = {
  target: WorkTarget
  plan: RoomPlan
  onPreview: (value: boolean) => void
  loading: (value: boolean) => void
  busy: boolean
}

function Compare({ layer, label }: { layer: RoomLayer; label: string }) {
  const aspect = (1.5 * layer.width) / layer.height
  return (
    <figure>
      <div>
        <span style={{ aspectRatio: String(aspect), width: `${Math.min(100, 75 * aspect)}%` }}>
          <LayerPass layers={[layer]} style={{ left: 0, top: 0, width: '100%', height: '100%' }} />
        </span>
      </div>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

export function QuickFit({ target, plan, onPreview, loading, busy }: Props) {
  const library = useOfficeAssets()
  const picker = useRef<HTMLInputElement>(null)
  const [attempt, setAttempt] = useState<AssetPreview>()
  const [before, keep] = useState<RoomLayer>()
  const [problem, report] = useState('')
  const [note, say] = useState('')
  const destination = assetTargetFor(target)
  const slot = destination && ('instanceId' in destination ? destination.slot : destination.part)
  const catalog =
    library && destination && !('botId' in destination) && slot
      ? choiceList(library, destination, library.revision)
      : undefined
  const current = catalog?.current
  const choices = catalog?.parts.filter(({ part }) => part.slot === slot) ?? []
  const pending =
    attempt && current?.state === 'preview' && current.changeId === attempt.id
      ? choices.find(({ part }) => matches(part, attempt.ref))
      : undefined
  // A revoked loan can end the preview from another window while this studio is still open.
  const fitting = !!pending
  useLayoutEffect(() => {
    if (fitting) {
      onPreview(true)
      return () => onPreview(false)
    }
    return undefined
  }, [fitting, onPreview])
  useEffect(() => {
    return () => {
      if (attempt) {
        library?.cancel(attempt)
      }
    }
  }, [library, attempt])
  if (!library || !destination || !catalog) {
    return null
  }
  const origin = {
    originalId: target.instanceId ?? target.id,
    originalVersion: target.version,
    projectId: target.projectId
  }
  const layerId = target.instanceId ?? `shell/${target.part}`
  function reset() {
    if (attempt) {
      library?.cancel(attempt)
    }
    setAttempt(undefined)
    report('')
    say('')
  }
  async function apply(run: () => Promise<string>) {
    if (busy) {
      return
    }
    loading(true)
    report('')
    say('')
    const execute = async () => say(await run())
    await execute()
      .catch((err: unknown) => {
        report(err instanceof Error ? err.message : '原件未变，请重试。')
      })
      .finally(() => loading(false))
  }
  return (
    <div className="ys-fit">
      <input
        type="file"
        hidden
        accept=".yang.json,.json"
        aria-label="选取图样包"
        ref={picker}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) {
            void apply(async () => {
              const items = await library.register(file, destination, origin)
              return items.some((p) => p.slot === slot)
                ? '图样已收到，点一下试试。'
                : '这个包里没有这件能用的图样。'
            })
          }
        }}
      />
      <div className="ys-row" hidden={!!attempt}>
        <Button
          size="sm"
          variant="outline"
          disabled={busy || !!attempt}
          onClick={() => picker.current?.click()}
        >
          <GameArt name="folder" size={20} />
          导入图样包
        </Button>
        {current?.state === 'adopted' && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void apply(async () => {
                const event = await library.undo(destination, current.changeId)
                return event ? '这件已换回上一版。' : '已经是原配了。'
              })
            }
          >
            撤回替换
          </Button>
        )}
      </div>
      {catalog.stopped && !attempt && <p>原图样已停止共用，这件仍保留已换上的版本。</p>}
      {!attempt && !choices.length && !catalog.stopped && !busy && !problem && !note && (
        <p>这件还没有可试的图样，可以直接写想法或附参考图。</p>
      )}
      {!attempt &&
        choices.map(({ part: p, scope }) => (
          <div
            key={JSON.stringify([p.packId, p.partId, p.version])}
            className="ys-row"
            role="group"
            aria-label={`${p.label} ${p.version} · ${scopeLabels[scope]}`}
          >
            <Button
              size="sm"
              variant="outline"
              className="max-w-full"
              title={`${p.label} ${p.version} · ${p.packId}`}
              disabled={busy}
              aria-pressed={matches(p, current?.ref)}
              onClick={() => {
                reset()
                try {
                  const old = roomLayers(plan.key, plan).find((layer) => layer.id === layerId)
                  if (!old) {
                    report('找不到原件，请回房间重新选择。')
                    return
                  }
                  keep(library.roomLayer(plan.id, old))
                  const preview = library.preview(destination, p, origin)
                  setAttempt(preview)
                } catch (err) {
                  report(err instanceof Error ? err.message : '暂时没法试装。')
                }
              }}
            >
              <span className="min-w-0 truncate">
                试装 · {p.label} {p.version}
              </span>
            </Button>
            <span className="text-xs">{scopeLabels[scope]}</span>
            {(scope === 'private' || scope === 'shared') && (
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void apply(async () => {
                    const share = scope === 'private'
                    await library.setShared(destination, p, share)
                    return share
                      ? '同公司的同类物件也能试装这一版。'
                      : '已停止共用，已经换上的物件保持原样。'
                  })
                }
              >
                <GameArt name="group" size={18} />
                {scope === 'private' ? '加入共用' : '撤销共用'}
              </Button>
            )}
          </div>
        ))}
      {attempt && !pending && !busy && (
        <div className="ys-row">
          <p role="alert">试装已失效，原件未变。请重新选择可用图样。</p>
          <Button size="sm" variant="outline" onClick={reset}>
            返回图样
          </Button>
        </div>
      )}
      {pending && (
        <div className="ys-compare mx-auto w-full max-w-[74dvh]">
          {before && <Compare layer={before} label="原样" />}
          <GameArt name="wand" size={24} />
          {before && <Compare layer={library.roomLayer(plan.id, before)} label="试装" />}
        </div>
      )}
      {attempt && pending && (
        <div className="ys-row">
          <b>
            {pending.part.label} {pending.part.version} · {scopeLabels[pending.scope]}
          </b>
          <Button size="sm" variant="outline" disabled={busy} onClick={reset}>
            取消试装
          </Button>
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void apply(async () => {
                const live = currentSpace()
                const original = findPiece(live, target)
                const unchanged = target.instanceId
                  ? original &&
                    original.room.id === target.roomId &&
                    original.piece.kindId === target.kindId
                  : live.rooms.some((room) => room.id === target.roomId)
                if (!unchanged || spaceHistory().problem) {
                  reset()
                  throw new Error('原件已变化，试装已取消。请回现场重新核对。')
                }
                const result = await library.adopt(attempt)
                reset()
                return result.id === attempt.id ? '只换了这一件。' : '请核对当前版本。'
              })
            }
          >
            <GameArt name="check" size={19} />
            只换这件
          </Button>
        </div>
      )}
      {note && <p role="status">{note}</p>}
      {problem && <p role="alert">{problem}</p>}
    </div>
  )
}
