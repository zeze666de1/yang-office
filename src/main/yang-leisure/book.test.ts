import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import type { LeisureRun, LeisureState } from '../../shared/yang-engines/leisure'
import { LeisureBook } from './book'

async function fixture() {
  const dir = await mkdtemp(join(tmpdir(), 'yang-leisure-'))
  onTestFinished(() => rm(dir, { recursive: true, force: true }))
  const root = join(dir, 'office')
  await mkdir(root)
  const file = join(root, 'yang-leisure.json')
  const changes: LeisureState[] = []
  const open = () => new LeisureBook(root, (state) => changes.push(state))
  return { root, file, changes, open, book: open() }
}

function run(status: LeisureRun['status'], number: number): LeisureRun {
  return {
    id: `794c6569-7375-4000-8000-${String(number).padStart(12, '0')}`,
    at: number,
    botId: 'employee',
    agent: 'codex',
    status
  }
}

it('never replaces an unreadable book and recovers unfinished work only on load', async () => {
  const { file, book, changes } = await fixture()
  await writeFile(file, '{')
  await expect(book.toggle(true)).rejects.toThrow()
  expect(await readFile(file, 'utf8')).toBe('{')
  expect(changes).toEqual([])
  const runs = [run('pending', 3), run('running', 2), run('preparing', 1), run('rest', 0)]
  const saved = JSON.stringify({ enabled: true, revision: 8, runs })
  await writeFile(file, saved)
  const [a, b] = await Promise.all([book.read(), book.read()])
  expect(a).toBe(b)
  expect(a.runs.map((r) => r.status)).toEqual(['unknown', 'unknown', 'unknown', 'rest'])
  expect(await readFile(file, 'utf8')).toBe(saved)
})

it('closes the gate immediately and persists a queued preparation and a late receipt in order', async () => {
  const { book, file, changes, open } = await fixture()
  const pending = run('pending', 1)
  await Promise.all([book.toggle(true), book.record(pending)])
  const preparing = book.record(run('preparing', 2))
  const closing = book.toggle(false)
  expect(book.enabled(1)).toBe(false)
  const late = book.acknowledge(pending.id, 'too late')
  await Promise.all([preparing, closing, late])
  expect(changes.map((s) => s.runs[0]?.status)).toEqual([
    undefined,
    'pending',
    'preparing',
    'withheld'
  ])
  expect(await open().read()).toEqual({
    enabled: false,
    revision: 2,
    runs: [run('withheld', 2), run('skipped', 1)]
  })
  if (process.platform !== 'win32') {
    expect((await stat(file)).mode & 0o777).toBe(0o600)
  }
})

it('merges usage with the committed receipt without reviving pending work', async () => {
  const { book, open } = await fixture()
  const pending = run('pending', 1)
  await book.toggle(true)
  await book.record(pending)
  await Promise.all([
    book.acknowledge(pending.id, 'done'),
    book.revise(pending.id, (current) => ({ ...current, tokens: 42 })),
    book.acknowledge(pending.id, 'late')
  ])
  expect((await open().read()).runs).toEqual([
    { ...pending, status: 'applied', receipt: 'done', tokens: 42 }
  ])
})

it('rejects a failed save, stops delivery and persists a later explicit close', async () => {
  const { root, book, open, changes } = await fixture()
  await book.toggle(true)
  const moved = `${root}-moved`
  await rename(root, moved)
  await expect(book.toggle(false)).rejects.toThrow()
  expect(book.enabled()).toBe(false)
  expect(changes).toHaveLength(1)
  await rename(moved, root)
  expect((await open().read()).enabled).toBe(true)
  await book.toggle(false)
  expect((await open().read()).enabled).toBe(false)
})

it('does not replace damage introduced after the company was loaded', async () => {
  const { book, file, changes } = await fixture()
  await book.toggle(true)
  await writeFile(file, '{')
  await expect(book.record(run('preparing', 1))).rejects.toThrow('leisure_record_changed')
  expect(await readFile(file, 'utf8')).toBe('{')
  expect(book.enabled()).toBe(false)
  expect(changes).toHaveLength(1)
})
