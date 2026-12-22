import { Badge } from '@/components/ui/badge'
import type { Delivery } from '../../../../shared/yang-deliveries'

type Version = { number: number; latest: boolean }
const indices = new WeakMap<readonly Delivery[], Map<string, Version>>()

// Use the full inbox snapshot: recorded DESC, rowid DESC, with relays already folded in.
function versionIndex(rows: readonly Delivery[]) {
  const cached = indices.get(rows)
  if (cached) {
    return cached
  }
  const index = new Map<string, Version>()
  const groups = Map.groupBy(rows, ({ room, filename }) => JSON.stringify([room, filename]))
  for (const group of groups.values()) {
    if (group.length < 2) {
      continue
    }
    for (const [i, row] of group.entries()) {
      index.set(row.id, { number: group.length - i, latest: i === 0 })
    }
  }
  indices.set(rows, index)
  return index
}

export function DeliveryVersion({ row, rows }: { row: Delivery; rows: readonly Delivery[] }) {
  const version = versionIndex(rows).get(row.id)
  return version ? (
    <Badge
      variant={version.latest ? 'secondary' : 'outline'}
      title="按本话题同名文件的收件顺序编号"
    >
      {version.latest && '最新 · '}第 {version.number} 版
    </Badge>
  ) : null
}
