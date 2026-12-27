import { Button } from '@/components/ui/button'
import { slots, type LookSlot } from './catalogue'
import type { useFitting } from './useFitting'

const layerSlots = new Set<LookSlot>(['hair', 'coat', 'glasses', 'prop', 'pin'])
const scopeNames = { private: '仅本人', shared: '已共用', borrowed: '同事共用', public: '通用' }

export function ImportedPieces({ fitting }: { fitting: ReturnType<typeof useFitting> }) {
  const {
    assets,
    active,
    busy,
    adopted,
    pending,
    problem,
    target,
    fittingSession,
    withAssets,
    changeTarget,
    current,
    fit,
    setMessage
  } = fitting
  if (!assets || !layerSlots.has(active)) {
    return null
  }
  const imports = assets
    .list(undefined, target)
    .filter(
      (part) =>
        part.slot === active && ['outfit', 'accessory', 'hair', 'action'].includes(part.kind)
    )
  return (
    <div className="flex flex-wrap items-center gap-1">
      <label className="relative cursor-pointer rounded-md border px-2 py-1 text-xs focus-within:ring">
        试穿新件
        <input
          className="sr-only"
          type="file"
          disabled={busy || !!problem}
          aria-label="导入造型部件"
          onChange={(e) => {
            const file = e.currentTarget.files?.[0]
            e.currentTarget.value = ''
            if (file) {
              const session = fittingSession.current
              void withAssets(async () => {
                const origin = {
                  originalId: changeTarget(active).kindId,
                  originalVersion: current.version
                }
                const matches = (await assets.register(file, target, origin)).filter(
                  (item) => item.slot === active && assets.access(target, item) !== 'denied'
                )
                // A cancelled fitting or a different wearer must not inherit a late preview.
                if (session !== fittingSession.current) {
                  return
                }
                if (matches.length) {
                  fit(matches[0])
                } else {
                  setMessage('没有适合这个部位、可供本人试穿的新件。')
                }
              })
            }
          }}
        />
      </label>
      {imports.map((item) => {
        const access = assets.access(target, item)
        if (access === 'denied') {
          return null
        }
        const own = access === 'private' || access === 'shared'
        const share = access === 'private'
        return (
          <div
            key={[item.packId, item.version, item.partId].join('/')}
            role="group"
            aria-label={`${item.label} · ${item.version}`}
            className="yang-fit-piece"
          >
            <Button
              size="xs"
              variant="outline"
              title={`${item.label} · ${item.packId} · ${item.version}`}
              aria-pressed={
                adopted?.ref.packId === item.packId &&
                adopted.ref.partId === item.partId &&
                adopted.ref.version === item.version
              }
              disabled={busy || !!problem}
              onClick={() => fit(item)}
            >
              {item.label}
            </Button>
            <span className="min-w-0 break-all text-xs">
              {scopeNames[access]} · {item.version}
            </span>
            {own && (
              <Button
                size="xs"
                variant="outline"
                disabled={busy || !!problem}
                onClick={() =>
                  void withAssets(async () => {
                    await assets.setShared(target, item, share)
                    setMessage(
                      share ? '同事现在可以试穿这件。' : '已撤销共用，已穿上的同事保留原样。'
                    )
                  })
                }
              >
                {share ? '加入共用' : '撤销共用'}
              </Button>
            )}
          </div>
        )
      })}
      {adopted?.state === 'adopted' && (
        <Button
          size="xs"
          variant="outline"
          disabled={busy || !!pending}
          onClick={() =>
            void withAssets(async () => {
              const change = await assets.undo(target, adopted.changeId)
              if (change) {
                setMessage(`已撤回这件${slots[active]}`)
              }
            })
          }
        >
          撤回新件
        </Button>
      )}
    </div>
  )
}
