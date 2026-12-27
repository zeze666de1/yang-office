import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import {
  assetTargetFor,
  installWorkAsset,
  previewWorkAsset,
  registerWorkAsset,
  useOfficeAssets,
  type AssetFrame,
  type AssetLibrary,
  type AssetPart,
  type AssetPreview
} from '../assets'
import { Field, hint, row } from '../company/elements'
import type { Company } from '../company/roster'
import { LayerPass } from '../rooms/RoomLayers'
import { currentSpace, type Space } from '../space'
import { canBuild, requiresEngineer } from './dispatch'
import type { WorkOrder } from './model'
import { requireCurrent } from './orders'
import { installationAt, recordWithdrawal, reviseWork } from './store'
import { verifySource, frozenPack, verifySite, sourceFor, availableParts } from './part-checks'

type Props = {
  order: WorkOrder
  company: Company
  files: Delivery[]
  unavailable: boolean
  run: (operation: (signal: AbortSignal) => Promise<void> | void) => Promise<void>
  refresh: (signal: AbortSignal) => Promise<WorkOrder>
}

function PartImage({ frame }: { frame: AssetFrame }) {
  const [, , width, height] = frame.rect
  return (
    <div className="relative isolate w-32" style={{ aspectRatio: `${width} / ${height}` }}>
      <LayerPass
        layers={[{ ...frame, id: frame.changeId, x: 0, y: 0, width: 100, height: 100, depth: 0 }]}
      />
    </div>
  )
}

export async function undoPart(
  order: WorkOrder,
  library: ReturnType<typeof useOfficeAssets>,
  revision = order.revision
) {
  requireCurrent(order)
  const site = assetTargetFor(order.target)
  const installation = installationAt(order, revision)
  if (
    !library ||
    !site ||
    installation?.kind !== 'asset' ||
    !installation.assetId ||
    library.frame(site)?.changeId !== installation.assetId ||
    library.frame(site)?.state !== 'adopted'
  ) {
    throw new Error('这处部件已经换版，保留当前实物。')
  }
  const undone = await library.undo(site, installation.assetId)
  if (!undone || library.frame(site)?.changeId === installation.assetId) {
    throw new Error('尚未确认恢复结果，请核对原部位。')
  }
  recordWithdrawal(order, revision)
}

export function WorkParts({ order, company, files, unavailable, run, refresh }: Props) {
  const library = useOfficeAssets()
  const context = useRef({ company, library, unavailable })
  useLayoutEffect(() => {
    context.current = { company, library, unavailable }
  }, [company, library, unavailable])
  const [selection, select] = useState<{
    file: Delivery
    parts: AssetPart[]
    library: AssetLibrary
  }>()
  const [trial, show] = useState<{ preview: AssetPreview; space: Space; file: Delivery }>()
  const [note, write] = useState('')
  const site = assetTargetFor(order.target)
  const installation = order.installation
  useEffect(
    () => () => {
      if (trial) {
        library?.cancel(trial.preview)
      }
    },
    [library, trial]
  )
  if (
    !site ||
    !library ||
    order.intent === 'expand' ||
    order.status === 'restored' ||
    (installation && installation.kind !== 'asset')
  ) {
    return null
  }
  const packs = files.filter((f) => /\.yang\.json$/i.test(f.filename))
  const frame = library.frame(trial?.preview.target ?? site)
  const applied =
    installation?.assetId &&
    frame?.state === 'adopted' &&
    frame.changeId === installation.assetId &&
    (!installation.version || frame.ref.version === installation.version)
  const access = applied && frame ? library.access(site, frame.ref) : undefined
  const slot = 'instanceId' in site ? order.target.kindId : site.part
  const candidates =
    selection?.library === library ? availableParts(library, site, selection.parts, slot) : []
  const enabled = !unavailable && (!requiresEngineer(order) || canBuild(order))
  function currentSite(item: WorkOrder, space: Space) {
    const latest = context.current
    if (latest.library !== library || latest.unavailable) {
      throw new Error('当前公司或在岗信息有变化，请重新核对。')
    }
    return verifySite(item, latest.company, space)
  }

  const cancel = () => {
    if (trial) {
      library.cancel(trial.preview)
    }
    show(undefined)
  }

  async function load(file: Delivery, signal: AbortSignal) {
    if (!library || !site) {
      return
    }
    cancel()
    select(undefined)
    const latest = await refresh(signal)
    verifySource(latest, file)
    const source = await frozenPack(file)
    requireCurrent(latest, signal)
    const space = currentSpace()
    const live = currentSite(latest, space)
    const registered = await registerWorkAsset(
      library,
      live.current,
      source,
      sourceFor(live.current, file)
    )
    requireCurrent(latest, signal)
    currentSite(live.current, space)
    const parts = availableParts(library, live.site, registered, slot)
    if (!parts.length) {
      throw new Error('这版没有适合此处且可用的部件，请核对部位和共用范围。')
    }
    select({ file, parts, library })
  }

  function preview(part: AssetPart) {
    if (!library || !selection) {
      return
    }
    requireCurrent(order)
    const space = currentSpace()
    const live = currentSite(order, space)
    verifySource(order, selection.file)
    if (
      library !== selection.library ||
      library.access(live.site, part) === 'denied' ||
      !availableParts(library, live.site, [part], slot).length
    ) {
      throw new Error('这件部件的使用范围或版本已变，请核对原件。')
    }
    const chosen = previewWorkAsset(
      library,
      live.current,
      part,
      sourceFor(live.current, selection.file)
    )
    show({ preview: chosen, space, file: selection.file })
  }

  async function apply(signal: AbortSignal) {
    if (!library || !site || !trial) {
      return
    }
    await frozenPack(trial.file)
    const latest = await refresh(signal)
    requireCurrent(latest, signal)
    const live = currentSite(latest, trial.space)
    verifySource(latest, trial.file)
    const active = library.frame(live.site)
    if (
      library !== selection?.library ||
      active?.state !== 'preview' ||
      active.changeId !== trial.preview.id ||
      trial.preview.origin.originalVersion !== live.current.target.version ||
      library.access(live.site, trial.preview.ref) === 'denied'
    ) {
      throw new Error('试看、原版或共用范围已变，请重新核对。')
    }
    const result = await installWorkAsset(library, live.current, trial.preview)
    try {
      requireCurrent(latest, signal)
      currentSite(live.current, trial.space)
      reviseWork(latest, { installation: result, status: 'installed' })
    } catch (error) {
      if (result.assetId) {
        await library.undo(live.site, result.assetId)
      }
      throw error
    }
    show(undefined)
    select(undefined)
  }

  async function changeSharing(signal: AbortSignal, shared: boolean) {
    if (!library || !installation?.assetId || !frame || !applied) {
      return
    }
    requireCurrent(order, signal)
    const live = currentSite(order, currentSpace())
    const active = library.frame(live.site)
    if (
      active?.state !== 'adopted' ||
      active.changeId !== installation.assetId ||
      library.access(live.site, active.ref) !== (shared ? 'private' : 'shared')
    ) {
      throw new Error('这处部件或使用范围已变，请核对当前版本。')
    }
    await library.setShared(live.site, active.ref, shared)
  }

  async function check(signal: AbortSignal) {
    if (!library || !site || !installation?.assetId || !note.trim()) {
      return
    }
    const latest = await refresh(signal)
    const file = files.find((f) => f.id === installation.deliveryId)
    if (!file) {
      throw new Error('原交件已变化，暂不能登记通过。')
    }
    verifySource(latest, file)
    await frozenPack(file)
    requireCurrent(latest, signal)
    const live = currentSite(latest, currentSpace())
    const active = library.frame(live.site)
    if (active?.state !== 'adopted' || active.changeId !== installation.assetId) {
      throw new Error('原部件已换版，请再核实现场。')
    }
    reviseWork(latest, { status: 'complete', checked: { at: Date.now(), note: note.trim() } })
  }

  return (
    <section className="space-y-2 border-t pt-2" aria-label="工单部件">
      {!installation && !packs.length && (
        <p className={hint}>收到适配的 .yang.json 图样包后，在这里核对部件、原位试看。</p>
      )}
      {!installation &&
        packs.map((file) => (
          <Button
            key={file.id}
            size="xs"
            disabled={!enabled}
            variant="outline"
            className="h-auto max-w-full text-left whitespace-normal wrap-anywhere"
            onClick={() => void run((signal) => load(file, signal))}
          >
            核对部件 · {file.filename}
            {packs.some((p) => p.id !== file.id && p.filename === file.filename) &&
              ` · ${file.author} · 留版 ${file.id.slice(-8)}`}
          </Button>
        ))}
      {!installation && selection && (
        <div className={row}>
          {!candidates.length && (
            <p className={hint}>当前没有可在此处试用的部件，请核对版本和共用范围。</p>
          )}
          {candidates.map((part) => (
            <Button
              size="xs"
              variant="outline"
              key={part.partId}
              disabled={!enabled}
              onClick={() => void run(() => preview(part))}
            >
              试看 · {part.label} {part.version}
            </Button>
          ))}
        </div>
      )}
      {trial &&
        frame?.state === 'preview' &&
        frame.changeId === trial.preview.id &&
        library.access(trial.preview.target, trial.preview.ref) !== 'denied' && (
          <>
            <PartImage frame={frame} />
            <div className={row}>
              <Button size="sm" disabled={!enabled} onClick={() => void run(apply)}>
                仅替换这件
              </Button>
              <Button size="sm" variant="ghost" onClick={cancel}>
                取消试看
              </Button>
            </div>
          </>
        )}
      {installation &&
        (applied && frame ? (
          <>
            <PartImage frame={frame} />
            <p className={hint}>已核对安装版本 {installation.version} · 原件可恢复。</p>
            {(access === 'private' || access === 'shared') && (
              <div className={row}>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={unavailable}
                  onClick={() => void run((signal) => changeSharing(signal, access === 'private'))}
                >
                  {access === 'private' ? '加入共用' : '撤销共用'}
                </Button>
                <span className={hint}>
                  {access === 'private'
                    ? '当前专用。加入共用后，同公司其他人可试用这一版。'
                    : '撤销共用会停止他人试用，保留已装部件。撤回本单部件不会撤销共用。'}
                </span>
              </div>
            )}
            {access === 'public' && <p className={hint}>原通用件，沿用已有范围。</p>}
            {access === 'borrowed' && (
              <p className={hint}>使用了他人共用的部件，范围由原件持有人管理。</p>
            )}
            {access === 'denied' && <p className={hint}>已停止共用，保留这次安装。</p>}
            {!order.checked && (
              <>
                <Field label="现场试用结果">
                  <Textarea
                    value={note}
                    onChange={(e) => write(e.target.value)}
                    rows={2}
                    maxLength={1000}
                    placeholder="核实指定部位的变化，并检查其他同款是否保持原样。"
                  />
                </Field>
                <Button
                  size="xs"
                  disabled={!enabled || !note.trim()}
                  onClick={() => void run(check)}
                >
                  核对实物并登记复试通过
                </Button>
              </>
            )}
            <Button
              size="xs"
              variant="outline"
              onClick={() => void run(() => undoPart(order, library))}
            >
              撤回本单部件
            </Button>
          </>
        ) : (
          <p className={hint}>未读到本单部件，保留现在的版本。</p>
        ))}
    </section>
  )
}
