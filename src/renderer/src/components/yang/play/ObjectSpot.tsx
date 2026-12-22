import { GameArt } from '../illustration'
import { imagePreview, type Fixture } from './furniture'
import { ridingCollection } from './riding'
import type { Room } from './room'

const icons = {
  art: 'image',
  mail: 'mail',
  file: 'file',
  book: 'book',
  project: 'project',
  tool: 'tool'
} as const

export function ObjectSpot({ spot, room, active }: { spot: Fixture; room: Room; active: boolean }) {
  const { item, zone, id, label } = spot
  const [x, y, w, h] = zone
  const collection = id === ridingCollection.id
  const src = imagePreview(item?.image)
  const icon = item?.kind === 'art' && !src ? 'file' : item ? icons[item.kind] : 'spark'
  const extension =
    item?.kind === 'art' && !src && /\.[a-z0-9]{1,5}$/i.test(label)
      ? label.split('.').at(-1)?.toUpperCase()
      : undefined
  return (
    <button
      type="button"
      className="yp-object"
      data-item={collection ? undefined : item?.kind}
      data-collection={collection ? 'motor' : undefined}
      data-binding={
        item?.kind === 'book' ? (id.startsWith('archive/mark/') ? 'source' : 'copy') : undefined
      }
      data-spot={id}
      data-side={x + w / 2 < 18 ? 'left' : x + w / 2 > 82 ? 'right' : 'center'}
      data-low={y + h / 2 > 65}
      data-active={active}
      style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}
      aria-label={collection ? '走近红色杜卡迪 SFV4，看看车和头盔' : label}
      onClick={() => room.use(id)}
    >
      {!collection && (
        <span className="yp-icon" aria-hidden>
          <GameArt name={icon} />
          {extension && <span>{extension}</span>}
          {src && (
            <img
              src={src}
              alt=""
              draggable={false}
              onError={(e) => {
                e.currentTarget.hidden = true
              }}
              key={src}
            />
          )}
          {item?.count != null && item.count > 0 && <span>{item.count}</span>}
        </span>
      )}
      <span className="yp-tag">{label}</span>
    </button>
  )
}
