import { Fragment, useMemo, type CSSProperties } from 'react'
import { useOfficeAssets } from '../assets'
import type { RoomFinish, RoomLayer } from './module-types'
import { roomLayers } from './modules'
import { lookup, props } from './parts'

type Appearance = { className?: string; style?: CSSProperties }

function paint({
  url,
  sheet: [w, h],
  rect: [x, y, width, height]
}: Pick<RoomLayer, 'url' | 'sheet' | 'rect'>): CSSProperties {
  return {
    backgroundImage: `url("${url}")`,
    backgroundPosition: `${(100 * x) / (w - width || 1)}% ${(100 * y) / (h - height || 1)}%`,
    backgroundSize: `${(100 * w) / width}% ${(100 * h) / height}%`,
    backgroundRepeat: 'no-repeat',
    imageRendering: 'pixelated',
    pointerEvents: 'none'
  }
}

export function PieceIcon({ kindId, className, style }: Appearance & { kindId: string }) {
  const frame = lookup(props, kindId, props.cabinet)
  const [, , w, h] = frame.rect
  return (
    <span
      aria-hidden
      className={className}
      style={{
        ...paint(frame),
        display: 'inline-block',
        width: `${Math.min(1, w / h)}em`,
        aspectRatio: `${w} / ${h}`,
        ...style
      }}
    />
  )
}

type Props = Appearance & {
  roomKey: string
  roomId?: string
  finish?: RoomFinish
  pass?: 'foundation' | 'objects'
}

export function useRoomLayers(key: string, finish?: RoomFinish, explicitRoomId?: string) {
  const roomId = explicitRoomId === undefined ? finish?.id : explicitRoomId
  const assets = useOfficeAssets()
  const revision = assets?.revision
  return useMemo(() => {
    const layers = roomLayers(key, finish)
    if (!assets || !roomId || revision === undefined) {
      return layers
    }
    return layers.map((layer) => assets.roomLayer(roomId, layer))
  }, [key, finish, roomId, assets, revision])
}

export function RoomLayers({ roomKey, roomId, finish, ...appearance }: Props) {
  const layers = useRoomLayers(roomKey, finish, roomId)
  return <LayerPass {...appearance} layers={layers} />
}

type Pass = Appearance & {
  layers: readonly RoomLayer[]
  pass?: Props['pass']
  opacity?: (layer: RoomLayer) => number
}

/** A fragment keeps furniture and actor feet in the same CSS stacking context. */
export function LayerPass({ layers, className, style, pass, opacity }: Pass) {
  return layers.map((layer) => {
    if (pass && (pass === 'foundation') !== layer.depth < 0) {
      return null
    }
    const tile: CSSProperties = {
      ...paint(layer),
      position: 'absolute',
      left: `${layer.x}%`,
      top: `${layer.y}%`,
      width: `${layer.width}%`,
      height: `${layer.height}%`,
      zIndex: Math.round(layer.depth * 100),
      opacity: opacity?.(layer),
      transform: layer.flipX ? 'scaleX(-1)' : undefined,
      ...style
    }
    return (
      <Fragment key={layer.id}>
        {layer.shadow && (
          <span
            aria-hidden
            style={{
              ...tile,
              zIndex: -2,
              transformOrigin: '50% 100%',
              transform: `translate(2%, 5%) scale(${layer.flipX ? -1 : 1}, 0.28)`,
              filter: 'brightness(0.16)',
              opacity: 0.25
            }}
          />
        )}
        <span aria-hidden className={className} data-room-layer={layer.id} style={tile} />
      </Fragment>
    )
  })
}
