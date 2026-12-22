import { homedir } from 'node:os'
import { join } from 'node:path'
import { readFileSync, statSync } from 'node:fs'
import { desktopUserDataPath } from '../../../shared/app-lifecycle/identity/desktop-user-data-path'
import { resolveDesktopProfile } from '../../../shared/remote-runtime/serve-supervisor/serve-user-data-path'
import {
  findTransport,
  getRuntimeMetadataPath,
  type RuntimeMetadata
} from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import { runtimeAccessDeniedError } from '../connection/runtime-access-denied'
import { RuntimeClientError } from '../connection/types'

export function readMetadata(userDataPath: string): RuntimeMetadata {
  const metadataPath = getRuntimeMetadataPath(userDataPath)
  try {
    const metadata = JSON.parse(readFileSync(metadataPath, 'utf8')) as RuntimeMetadata | null
    if (!metadata || !findTransport(metadata, 'unix', 'named-pipe') || !metadata.authToken) {
      throw new RuntimeClientError(
        'runtime_unavailable',
        `Orca runtime metadata is incomplete at ${metadataPath}`
      )
    }
    return metadata
  } catch (error) {
    if (error instanceof RuntimeClientError) {
      throw error
    }
    const denied = error instanceof Error ? runtimeAccessDeniedError(error, metadataPath) : null
    throw (
      denied ??
      new RuntimeClientError(
        'runtime_unavailable',
        `Could not read Orca runtime metadata at ${metadataPath}.`
      )
    )
  }
}

// Offline admission and serve preflight treat a denied read as absent; status opts in to report it.
export function tryReadMetadata(
  userDataPath: string,
  { throwOnAccessDenied = false }: { throwOnAccessDenied?: boolean } = {}
): RuntimeMetadata | null {
  const metadataPath = getRuntimeMetadataPath(userDataPath)
  try {
    return JSON.parse(readFileSync(metadataPath, 'utf8')) as RuntimeMetadata | null
  } catch (error) {
    const denied =
      throwOnAccessDenied && error instanceof Error
        ? runtimeAccessDeniedError(error, metadataPath)
        : null
    if (denied && shouldReportDenial(metadataPath)) {
      throw denied
    }
    return null
  }
}

function shouldReportDenial(path: string): boolean {
  const uid = process.getuid?.()
  // Windows has no uid to compare, and its EPERM can be a transient replace or an elevated run's file.
  if (uid === undefined) {
    return false
  }
  try {
    // Another user's file (e.g. left by sudo) is stale for us; a launch replaces it, as before.
    return statSync(path).uid === uid
  } catch {
    return true
  }
}

export function getDefaultUserDataPath(
  platform: NodeJS.Platform = process.platform,
  homeDir = homedir(),
  env: NodeJS.ProcessEnv = process.env
): string {
  const isDev = env.ORCA_APP_EXECUTABLE_NEEDS_APP_ROOT === '1'
  const override = env.ORCA_USER_DATA_PATH || (isDev ? env.ORCA_DEV_USER_DATA_PATH : undefined)
  const appData = platformAppDataPath(platform, homeDir, env)
  const profile = resolveDesktopProfile({
    requested: desktopUserDataPath(isDev, appData, homeDir, override),
    fallback: desktopUserDataPath(isDev, appData, homeDir),
    appData,
    home: homeDir,
    platform
  })
  if (!profile) {
    throw new Error('The Yang Office profile points to an Orca profile.')
  }
  return profile.path
}

/** The packaged app's own default profile, ignoring any CLI override. */
export function getPlatformUserDataPath(
  platform: NodeJS.Platform = process.platform,
  homeDir = homedir()
): string {
  return desktopUserDataPath(false, platformAppDataPath(platform, homeDir, process.env), homeDir)
}

function platformAppDataPath(
  platform: NodeJS.Platform,
  homeDir: string,
  env: NodeJS.ProcessEnv
): string {
  if (platform === 'darwin') {
    return join(homeDir, 'Library', 'Application Support')
  }
  if (platform === 'win32') {
    return env.APPDATA || process.env.APPDATA || join(homeDir, 'AppData', 'Roaming')
  }
  return env.XDG_CONFIG_HOME || process.env.XDG_CONFIG_HOME || join(homeDir, '.config')
}
