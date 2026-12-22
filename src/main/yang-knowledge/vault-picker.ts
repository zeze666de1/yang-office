import { readFile, realpath, stat } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { z } from 'zod'

export async function inspectFederation(file: string) {
  const workspaceRoot = await realpath(dirname(file))
  const config = z
    .object({
      schema_version: z.literal(1),
      runtime_dir: z.string().min(1),
      vaults: z
        .array(
          z.object({
            vault_id: z.string().min(1),
            display_name: z.string().min(1),
            root: z.string().min(1)
          })
        )
        .length(2)
    })
    .parse(JSON.parse(await readFile(join(workspaceRoot, 'federated-vaults.json'), 'utf8')))
  const api = join(workspaceRoot, 'scripts', 'lib', 'federated-vault-index.mjs')
  if (
    !(await stat(api)).isFile() ||
    !(await stat(resolve(workspaceRoot, config.runtime_dir, 'current.json'))).isFile()
  ) {
    throw new Error('Unavailable publication')
  }
  const vaults = await Promise.all(
    config.vaults.map(async (v) => {
      if (!(await stat(resolve(workspaceRoot, v.root))).isDirectory()) {
        throw new Error('Missing root')
      }
      return { id: v.vault_id, name: v.display_name }
    })
  )
  return { workspaceRoot, vaults }
}

export async function pickFederation() {
  const { showSingleFlightOpenDialog } = await import('../ipc/dialogs/single-flight-open-dialog')
  const { dialog, BrowserWindow } = await import('electron')
  const pick = await showSingleFlightOpenDialog(
    {
      title: '选择已有知识工程的 federated-vaults.json',
      properties: ['openFile'],
      filters: [{ name: '联邦配置', extensions: ['json'] }]
    },
    BrowserWindow.getFocusedWindow()
  )
  const file = pick.filePaths[0]
  if (pick.canceled || !file) {
    return null
  }
  if (!/[\\/]federated-vaults\.json$/i.test(file)) {
    throw new Error('Unexpected file')
  }
  const selection = await inspectFederation(file)
  const confirmed = await dialog.showMessageBox({
    type: 'warning',
    message: '信任这个知识工程？',
    detail: `检索时将运行该工程的 scripts/lib/federated-vault-index.mjs。仅选择自己信任且受保护的目录。\n\n${selection.workspaceRoot}`,
    buttons: ['取消', '信任并选择资料库'],
    defaultId: 0,
    cancelId: 0
  })
  return confirmed.response === 1 ? selection : null
}
