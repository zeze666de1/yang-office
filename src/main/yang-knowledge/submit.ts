import { readFile, realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import { runProcess } from '@orca/process-host'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { nodeModeEnv } from '../../shared/runtime/install-sibling-require'
import type { KnowledgeReply } from '../../shared/yang-knowledge'
import { fingerprint } from './bookmarks'
import { federated } from './federation'
import type { Binding } from './policy'

type Vault = Extract<Binding, { kind: 'federated' }>
const note = lazyZodSchema(() =>
  z.object({ id: z.string().min(1), privacy: z.literal('internal') })
)
const deltaSchema = lazyZodSchema(() =>
  z.object({
    transaction_id: z.string().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,179}$/),
    target_binding: z.enum(['engineering', 'hotel']),
    status: z.literal('written'),
    summary: z.string().min(1),
    progress: note,
    decisions: z.array(note),
    stable_facts: z.array(note),
    write_scope: z.never().optional(),
    skill_registry_update: z.never().optional()
  })
)
async function within(root: string, file: string) {
  const actual = await realpath(file)
  const rel = relative(root, actual)
  if (!rel || isAbsolute(rel) || rel.split(sep)[0] === '..' || !(await stat(actual)).isFile()) {
    throw new Error('Invalid path')
  }
  return actual
}

export async function prepareDelta(source: Vault, file: string) {
  if (!source.hubWriter || source.privacy !== 'internal' || !source.noteIds?.length) {
    throw new Error('Read only')
  }
  const root = await realpath(source.workspaceRoot)
  const writer = await within(root, join(root, 'scripts', 'hub-writer.mjs'))
  const path = await within(root, file)
  if (!path.toLowerCase().endsWith('.json') || (await stat(path)).size > 8 * 1024 * 1024) {
    throw new Error('Invalid delta')
  }
  const raw = await readFile(path, 'utf8')
  const delta = deltaSchema.parse(JSON.parse(raw))
  const target = delta.target_binding
  const config = JSON.parse(
    await readFile(await within(root, join(root, 'knowledge-vault.json')), 'utf8')
  )
  const binding = config.bindings?.[target]
  if (
    config.schema_version !== 2 ||
    binding?.vault_id !== source.vaultId ||
    !(
      binding.access === 'read_write' ||
      (binding.access === 'read_write_via_gateway' && binding.write_via === 'hub-writer')
    )
  ) {
    throw new Error('Binding mismatch')
  }
  const ids = [delta.progress, ...delta.decisions, ...delta.stable_facts].map((n) => n.id)
  if (!ids.every((id) => source.noteIds?.includes(id))) {
    throw new Error('Unapproved notes')
  }
  return {
    root,
    writer,
    path,
    ids,
    target,
    summary: delta.summary,
    transaction: delta.transaction_id,
    hash: `sha256:${fingerprint(raw)}`
  }
}

export async function commitDelta(
  source: Vault,
  input: Awaited<ReturnType<typeof prepareDelta>>,
  check: () => Promise<void>
): Promise<KnowledgeReply> {
  const { root, writer, path, ids, target, transaction, hash } = input
  await check()
  if (JSON.stringify(await prepareDelta(source, path)) !== JSON.stringify(input)) {
    return { action: 'error', reason: 'denied' }
  }
  const { SystemRoot, TEMP, TMP, TMPDIR, HOME, USERPROFILE, LOCALAPPDATA, PATH } = process.env
  let written = false
  try {
    const result = await runProcess({
      program: process.execPath,
      args: [writer, '--transaction-id', transaction, `--${target}-delta`, path],
      cwd: root,
      env: nodeModeEnv({ SystemRoot, TEMP, TMP, TMPDIR, HOME, USERPROFILE, LOCALAPPDATA, PATH }),
      timeoutMs: 180000,
      maxOutputBytes: 1024 * 1024
    })
    if (result.code !== 0 || result.outputTruncated) {
      throw new Error('No receipt')
    }
    const receipt = JSON.parse(result.stdout)
    const child = receipt.children?.[0]
    if (
      receipt.transaction_id !== transaction ||
      receipt.inputs?.length !== 1 ||
      receipt.inputs[0].delta_hash !== hash ||
      receipt.status !== 'written' ||
      receipt.children?.length !== 1 ||
      child?.status !== 'written' ||
      child.vault_id !== source.vaultId ||
      child.binding !== target
    ) {
      throw new Error('Receipt mismatch')
    }
    await check()
    const committed = JSON.parse(
      await readFile(await within(root, join(root, child.receipt_path)), 'utf8')
    )
    if (
      typeof child.receipt_hash !== 'string' ||
      !child.receipt_hash ||
      committed.receipt_hash !== child.receipt_hash ||
      committed.delta_hash !== hash ||
      committed.transaction_id !== transaction
    ) {
      throw new Error('Changed receipt')
    }
    written = true
    const hashes = Object.values(committed.path_hashes)
    const verified = await federated(source, check).verify(
      ids,
      hashes.filter((h): h is string => typeof h === 'string')
    )
    await check()
    return { action: 'write', receipt: transaction, verified }
  } catch {
    return written
      ? { action: 'write', receipt: transaction, verified: false }
      : { action: 'error', reason: 'unconfirmed' }
  }
}

export async function submitDelta(
  source: Vault,
  check: () => Promise<void>
): Promise<KnowledgeReply> {
  const { showSingleFlightOpenDialog } = await import('../ipc/dialogs/single-flight-open-dialog')
  const { BrowserWindow, dialog } = await import('electron')
  const selection = await showSingleFlightOpenDialog(
    {
      title: '选择原工程内已审定的原生知识增量',
      defaultPath: source.workspaceRoot,
      properties: ['openFile'],
      filters: [{ name: '知识增量', extensions: ['json'] }]
    },
    BrowserWindow.getFocusedWindow()
  )
  const path = selection.filePaths[0]
  if (!path || selection.canceled) {
    return { action: 'cancelled' }
  }
  const input = await prepareDelta(source, path)
  const answer = await dialog.showMessageBox({
    type: 'warning',
    message: '提交到原库并按原规则更新索引？',
    detail: [
      source.name,
      input.target,
      input.transaction,
      input.ids.join('、'),
      input.path,
      input.summary.slice(0, 500)
    ].join('\n'),
    buttons: ['取消', '提交本次增量'],
    defaultId: 0,
    cancelId: 0
  })
  if (answer.response !== 1) {
    return { action: 'cancelled' }
  }
  return commitDelta(source, input, check)
}
