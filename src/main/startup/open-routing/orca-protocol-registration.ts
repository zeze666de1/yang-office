import type { App } from 'electron'
import { DESKTOP_PROTOCOL } from '../../../shared/app-lifecycle/identity/app-identity'

/**
 * Registers `yang-office://` with Windows, which NSIS installs leave unregistered; macOS reads it from
 * Info.plist and Linux packages from the desktop entry. Only packaged desktop launches register,
 * so dev, test and serve runs never take over the machine's handler.
 */
export function registerOrcaProtocolClient(
  app: Pick<App, 'isPackaged' | 'isDefaultProtocolClient' | 'setAsDefaultProtocolClient'>,
  options: { platform: NodeJS.Platform; desktopLaunch: boolean }
): boolean {
  if (options.platform !== 'win32' || !app.isPackaged || !options.desktopLaunch) {
    return false
  }
  if (app.isDefaultProtocolClient(DESKTOP_PROTOCOL)) {
    return false
  }
  try {
    return app.setAsDefaultProtocolClient(DESKTOP_PROTOCOL)
  } catch (error) {
    console.warn(`[protocol] Failed to register ${DESKTOP_PROTOCOL}:// links:`, error)
    return false
  }
}
