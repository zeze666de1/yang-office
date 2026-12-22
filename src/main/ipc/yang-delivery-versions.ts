import { join } from 'node:path'
import { realpath } from 'node:fs/promises'
import { z } from 'zod'
import type { Delivery } from '../../shared/yang-deliveries'
import { fileSha256 } from '../node-runtime/pinned-runtime-materializer'
import { deliveryQuery } from './yang-delivery-worker'

type Latest = Pick<Delivery, 'id' | 'filename' | 'bytes'>

// A manager forwarding a colleague's link should keep the receipt, not earn a second adoption.
// Compare the latest saved bytes, never just a matching file name or size.
async function sameVersion(root: string, row: Delivery, last?: Latest): Promise<boolean> {
  if (
    !last ||
    row.filename !== last.filename ||
    last.bytes !== row.bytes ||
    !z.uuid().safeParse(last.id).success
  ) {
    return false
  }
  const prior = join(root, last.id, last.filename)
  if (
    (await realpath(prior).catch(() => null)) !== join(await realpath(root), last.id, last.filename)
  ) {
    return false
  }
  const [previous, incoming] = await Promise.all([
    fileSha256(prior),
    fileSha256(join(root, row.id, row.filename))
  ])
  return !!previous && previous === incoming
}

/** A concurrent collection may change the latest edition while hashing. Recheck under the write lock. */
export async function recordVersion(
  root: string,
  row: Delivery,
  latest?: Latest
): Promise<boolean> {
  for (;;) {
    const same = await sameVersion(root, row, latest)
    const outcome = await deliveryQuery(root, { action: 'record', row, previous: latest?.id, same })
    if (outcome !== 'retry') {
      return outcome === 'retained'
    }
    const next = await deliveryQuery(root, { action: 'probe', source: row })
    if (next.collected) {
      return false
    }
    latest = next.latest
  }
}

export async function listVersions(root: string) {
  const { deliveries, relays } = await deliveryQuery(root, { action: 'list' })
  const byId = new Map(deliveries.map((row) => [row.id, row]))
  for (const { edition, ...ref } of relays) {
    const row = byId.get(edition)
    if (row) {
      row.relays ??= []
      row.relays.push(ref)
    }
  }
  return deliveries
}
