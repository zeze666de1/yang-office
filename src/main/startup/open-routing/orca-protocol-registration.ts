import type { App } from 'electron'
import { skipsWindowsRegistration } from '../windows-registration'
import { DESKTOP_PROTOCOL } from '../../../shared/app-lifecycle/identity/app-identity'

// A packaged desktop launch can repair a missing or stale Windows protocol handler.
export function registerOrcaProtocolClient(
  app: Pick<App, 'isPackaged' | 'isDefaultProtocolClient' | 'setAsDefaultProtocolClient'>,
  options: { platform: NodeJS.Platform; desktopLaunch: boolean }
): boolean {
  if (options.platform !== 'win32' || !app.isPackaged || !options.desktopLaunch) {
    return false
  }
  if (skipsWindowsRegistration() || app.isDefaultProtocolClient(DESKTOP_PROTOCOL)) {
    return false
  }
  try {
    return app.setAsDefaultProtocolClient(DESKTOP_PROTOCOL)
  } catch (error) {
    console.warn(`[protocol] Failed to register ${DESKTOP_PROTOCOL}:// links:`, error)
    return false
  }
}
