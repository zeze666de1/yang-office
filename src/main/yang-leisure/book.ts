import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import * as z from 'zod'
import { runKeyedSerializedOperation } from '../../shared/concurrency/keyed-serialized-operations'
import { errnoCodeOrUnknown } from '../../shared/errors/errno-code'
import { durableWriteTempPath, writeFileDurableIfCurrent } from '../filesystem/durable-file-write'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { leisureRun, type LeisureRun, type LeisureState } from '../../shared/yang-engines/leisure'

const saved = lazyZodSchema(() =>
  z.object({
    revision: z.number().int().nonnegative(),
    enabled: z.boolean(),
    runs: z.array(leisureRun)
  })
)

async function readContents(path: string) {
  try {
    return await readFile(path, 'utf8')
  } catch (error) {
    if (errnoCodeOrUnknown(error) === 'ENOENT') {
      return undefined
    }
    throw error
  }
}

function restore(contents: string | undefined): LeisureState {
  if (contents === undefined) {
    return { enabled: false, revision: 0, runs: [] }
  }
  const data = saved.parse(JSON.parse(contents))
  return {
    ...data,
    runs: data.runs.map((run) =>
      ['preparing', 'running', 'pending'].includes(run.status) ? { ...run, status: 'unknown' } : run
    )
  }
}

export class LeisureBook {
  private readonly path: string
  private readonly queue = new Map<string, Promise<void>>()
  private data?: LeisureState
  private contents?: string
  private closing = 0
  private failed = false

  constructor(
    root: string,
    private readonly changed: (state: LeisureState) => void
  ) {
    this.path = join(root, 'yang-leisure.json')
  }

  enabled(revision?: number) {
    return (
      !!this.data?.enabled &&
      !this.closing &&
      (revision === undefined || revision === this.data.revision)
    )
  }

  // Serialize the read-modify-write, not the model turn. A failed load never supplies an empty book.
  private change(edit?: (state: LeisureState) => LeisureState | undefined) {
    return runKeyedSerializedOperation(this.queue, this.path, async () => {
      if (!this.data) {
        this.contents = await readContents(this.path)
        this.data = restore(this.contents)
      }
      const state = this.data
      const next = edit?.(state)
      if (!next) {
        return state
      }
      try {
        const contents = JSON.stringify(next)
        // A cached company can have been replaced or damaged while a different company was open.
        const committed = await writeFileDurableIfCurrent(
          durableWriteTempPath(this.path),
          this.path,
          contents,
          async () => (await readContents(this.path)) === this.contents,
          0o600
        )
        if (!committed) {
          throw new Error('leisure_record_changed')
        }
        this.contents = contents
      } catch (error) {
        this.failed = true
        this.data = { ...state, enabled: false, revision: state.revision + 1 }
        throw error
      }
      this.failed = false
      this.data = next
      this.changed(next)
      return next
    })
  }

  read() {
    return this.change()
  }

  async toggle(enabled: boolean) {
    // Close the delivery gate synchronously, even behind the first read or an in-flight save.
    if (!enabled) {
      this.closing++
    }
    try {
      return await this.change((state) => {
        if (!this.failed && state.enabled === enabled) {
          return undefined
        }
        return {
          enabled,
          revision: state.revision + 1,
          runs: state.runs.map((r) =>
            !enabled && r.status === 'preparing'
              ? { ...r, status: 'withheld' }
              : !enabled && r.status === 'pending'
                ? { ...r, status: 'skipped' }
                : r
          )
        }
      })
    } finally {
      if (!enabled) {
        this.closing--
      }
    }
  }

  record(run: LeisureRun) {
    return this.change((state) => ({
      ...state,
      runs: [leisureRun.parse(run), ...state.runs.filter((r) => r.id !== run.id)]
    }))
  }

  acknowledge(id: string, receipt?: string) {
    return this.revise(id, (run, state) =>
      run.status === 'pending' && state.enabled
        ? { ...run, status: receipt ? 'applied' : 'skipped', receipt }
        : undefined
    )
  }

  // Apply receipts, timeouts and usage to the latest committed run, never to an earlier snapshot.
  revise(id: string, edit: (run: LeisureRun, state: LeisureState) => LeisureRun | undefined) {
    return this.change((state) => {
      const run = state.runs.find((r) => r.id === id)
      const next = run && edit(run, state)
      if (next) {
        return { ...state, runs: state.runs.map((r) => (r.id === id ? leisureRun.parse(next) : r)) }
      }
      return undefined
    })
  }
}
