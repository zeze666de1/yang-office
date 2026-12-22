import type { autoUpdater as electronUpdaterAutoUpdater } from 'electron-updater'
import { NATIVE_APP_UPDATES_ENABLED } from '../../shared/updater/release-channel'

export type ElectronAutoUpdater = typeof electronUpdaterAutoUpdater

export function loadElectronAutoUpdater(): ElectronAutoUpdater {
  if (!NATIVE_APP_UPDATES_ENABLED) {
    throw new Error('Native app updates are disabled for Yang Office')
  }
  // Loading validates app.getVersion(); defer until packaged-update guards pass.
  return (require('electron-updater') as { autoUpdater: ElectronAutoUpdater }).autoUpdater
}
