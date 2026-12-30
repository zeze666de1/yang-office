import { findInErrorChain } from './provider-error-chain'

// Local trace only. Neither the error nor its persisted/refusal details are changed.
type Stage =
  | 'before-connect'
  | 'connect'
  | 'connected'
  | 'await-spawn'
  | 'identity'
  | 'after-identity'
  | 'initialize'
  | 'after-initialize'
type Evidence = {
  providerStage: Stage | 'spawn'
  providerStageMs: number
  providerBeforeStageMs: number
  providerHost: 'electron-main' | 'electron-utility' | 'bun' | 'node' | 'other'
  providerSpawnSyscall?: true
  providerOsCode?: string
  providerErrno?: number
}
const failures = new WeakMap<Error, Evidence>()
const osCodes = new Set([
  'EPERM',
  'EACCES',
  'ENOENT',
  'ENOTDIR',
  'EINVAL',
  'EAGAIN',
  'ENOMEM',
  'EMFILE',
  'EPIPE',
  'ETIMEDOUT'
])

function host(): Evidence['providerHost'] {
  if (process.type === 'browser') {
    return 'electron-main'
  }
  if (process.type === 'utility') {
    return 'electron-utility'
  }
  if ('bun' in process.versions) {
    return 'bun'
  }
  return process.versions.electron ? 'other' : 'node'
}

/** One attempt, without retaining the command, options, working directory or credentials. */
export class ProviderStartTrace {
  private readonly start = Date.now()
  private since = this.start

  constructor(private stage: Stage = 'before-connect') {}

  enter(stage: Stage): void {
    this.since = Date.now()
    this.stage = stage
  }

  failed(error: unknown): void {
    try {
      if (!(error instanceof Error)) {
        return
      }
      const os = findInErrorChain(error, (cause: NodeJS.ErrnoException) => {
        const spawn = typeof cause.syscall === 'string' && /^spawn(?: |$)/.test(cause.syscall)
        const code = cause.code && osCodes.has(cause.code) ? cause.code : undefined
        return spawn || code ? { spawn, code, errno: cause.errno } : undefined
      })
      failures.set(error, {
        providerStage: os?.spawn && this.stage === 'connect' ? 'spawn' : this.stage,
        ...(os?.spawn ? { providerSpawnSyscall: true } : {}),
        providerStageMs: Math.max(0, Date.now() - this.since),
        providerBeforeStageMs: Math.max(0, this.since - this.start),
        providerHost: host(),
        ...(os?.code ? { providerOsCode: os.code } : {}),
        ...(Number.isSafeInteger(os?.errno) ? { providerErrno: os?.errno } : {})
      })
    } catch {
      // A third-party error may expose throwing getters. Never replace the original failure.
    }
  }
}

export function providerStartEvidence(error: unknown): Evidence | undefined {
  try {
    return findInErrorChain(error, (inner) => failures.get(inner))
  } catch {
    return undefined
  }
}
