import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { z } from 'zod'
import type { Delivery, DeliverySource } from '../../shared/yang-deliveries'
import { fileSha256 } from '../node-runtime/pinned-runtime-materializer'
import { deliveryQuery } from './yang-delivery-worker'

type Latest = Pick<Delivery, 'id' | 'filename' | 'bytes' | 'sha256'>

async function integrity(root: string, row: Latest) {
  if (!row.sha256) {
    return 'legacy'
  }
  if (!z.uuid().safeParse(row.id).success || row.filename !== basename(row.filename)) {
    return 'changed'
  }
  const path = join(root, row.id, row.filename)
  const actual = await realpath(path).catch(() => null)
  if (!actual || actual !== join(await realpath(root), row.id, row.filename)) {
    return 'changed'
  }
  return (await fileSha256(path)) === row.sha256 ? 'verified' : 'changed'
}

export async function verifyVersion(root: string, row: Delivery, content?: Buffer) {
  if (!row.sha256) {
    throw new Error('旧留版没有原始校验记录，请定位原件核对。')
  }
  const ok = content
    ? createHash('sha256').update(content).digest('hex') === row.sha256
    : (await integrity(root, row)) === 'verified'
  if (!ok) {
    throw new Error('留版内容已变化，请定位原件核对。')
  }
}

// A direct link into this cabinet is a mention of that exact edition, even if newer work exists.
// Never infer this from matching names or content in a different workspace.
export async function recordMention(root: string, source: DeliverySource): Promise<boolean> {
  if (!isAbsolute(source.original)) {
    return false
  }
  const path = resolve(source.original)
  const folder = dirname(path)
  const id = basename(folder).toLowerCase()
  if (
    basename(dirname(folder)).toLowerCase() !== 'office-deliveries' ||
    !z.uuid().safeParse(id).success
  ) {
    return false
  }
  const denied = '这份留版不属于当前话题或已失效。'
  if (relative(root, dirname(folder)) !== '') {
    throw new Error(denied)
  }
  const file = await deliveryQuery(root, { action: 'find', id })
  if (!file || file.room !== source.room || relative(join(root, id, file.filename), path) !== '') {
    throw new Error(denied)
  }
  await verifyVersion(root, file)
  if (
    !file.sha256 ||
    !(await deliveryQuery(root, { action: 'mention', id, source, sha256: file.sha256 }))
  ) {
    throw new Error(denied)
  }
  return true
}

// A manager forwarding a colleague's link should keep the receipt, not earn a second adoption.
// Compare the latest saved bytes, never just a matching file name or size.
async function sameVersion(root: string, row: Delivery, last?: Latest): Promise<boolean> {
  if (
    !last ||
    row.filename !== last.filename ||
    last.bytes !== row.bytes ||
    last.sha256 !== row.sha256
  ) {
    return false
  }
  return (await integrity(root, last)) === 'verified'
}

/** A concurrent collection may change the latest edition while hashing. Recheck under the write lock. */
export async function recordVersion(
  root: string,
  row: Delivery,
  latest?: Latest
): Promise<boolean> {
  const expected = row.sha256
  row.sha256 = await fileSha256(join(root, row.id, row.filename))
  if (expected && row.sha256 !== expected) {
    throw new Error('核对后文件发生变化，请重新查看。')
  }
  if (!row.sha256) {
    throw new Error('无法核实留版内容，请重新收件。')
  }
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
  const { deliveries, relays, uses } = await deliveryQuery(root, { action: 'list' })
  const byId = new Map(deliveries.map((row) => [row.id, row]))
  const active = new Set<string>()
  for (const { targetId, ...use } of uses) {
    const row = byId.get(targetId)
    if (row && byId.has(use.sourceId)) {
      row.reuse ??= []
      row.reuse.push(use)
      if (use.revoked === null) {
        active.add(use.sourceId)
        active.add(targetId)
      }
    }
  }
  // Only live evidence needs fresh I/O. Bound simultaneous streams even for a large cabinet.
  const check = deliveries.filter((row) => active.has(row.id))
  for (let i = 0; i < check.length; i += 4) {
    await Promise.all(
      check.slice(i, i + 4).map(async (row) => {
        row.integrity = await integrity(root, row)
      })
    )
  }
  for (const row of deliveries) {
    if (!row.sha256) {
      row.integrity = 'legacy'
    }
  }
  for (const { edition, original, ...ref } of relays) {
    const row = byId.get(edition)
    if (row) {
      row.relays ??= []
      row.relays.push(original ? { ...ref, original } : ref)
    }
  }
  return deliveries
}
