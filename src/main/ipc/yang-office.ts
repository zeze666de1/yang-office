import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ipcMain } from 'electron'
import { DirectorySchema, type Directory } from '../../shared/yang-company/directory'
import {
  getOrcaProfileDirectory,
  getProfileUserDataPath
} from '../orca-profiles/profile-storage-paths'
import { isFullTrustUIRenderer } from './ui'
import { senderIs } from '../window/app-window-registry'
import type { Store } from '../persistence/loading-store/store'

async function importedDirectory(store: Store): Promise<Directory | null> {
  if (store.getProfileStorageDirectory() !== getOrcaProfileDirectory('local-default')) {
    return null
  }
  const path = join(getProfileUserDataPath(), 'yang-office-import', 'directory.json')
  try {
    const data = DirectorySchema.parse(JSON.parse(await readFile(path, 'utf8')))
    const ids = new Set(store.getBots().map((bot) => bot.id))
    if (data.cards.some((card) => !ids.has(card.botId))) {
      throw new Error('请核对本机导入的人事名册。')
    }
    return data
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null
    }
    throw error
  }
}

export function registerOfficeHandlers(store: Store): void {
  for (const channel of [
    'yang:knowledge',
    'yang:deliveries',
    'yang:directory',
    'yang:history',
    'yang:leisure',
    'yang:discovery'
  ]) {
    ipcMain.removeHandler(channel)
    ipcMain.handle(channel, async (event, request: unknown) => {
      if (
        !senderIs(event.sender, 'main') ||
        !isFullTrustUIRenderer(event.sender) ||
        event.senderFrame !== event.sender.mainFrame
      ) {
        throw new Error('请从办公楼主窗口查看资料。')
      }
      if (channel === 'yang:discovery') {
        const { handleDiscovery } = await import('./yang-discovery')
        return handleDiscovery(store, request)
      }
      if (channel === 'yang:history') {
        const { handleHistory } = await import('./yang-history')
        return handleHistory(store, request)
      }
      if (channel === 'yang:leisure') {
        const { handleLeisure } = await import('../yang-leisure/host')
        return handleLeisure(store, event.sender, request)
      }
      if (channel === 'yang:directory') {
        return importedDirectory(store)
      }
      if (channel === 'yang:deliveries') {
        const { handleDelivery } = await import('./yang-deliveries')
        return handleDelivery(store, request)
      }
      const { handleKnowledge } = await import('../yang-knowledge')
      return handleKnowledge(request, undefined, store)
    })
  }
}
