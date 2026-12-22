import {
  SERVE_USER_DATA_PATH_ENV,
  resolveDesktopProfile
} from '../../../shared/remote-runtime/serve-supervisor/serve-user-data-path'

/** Reject mismatched serve profiles before locking: a lock loss on the wrong profile can activate the user's desktop. */
export function checkedStartupUserDataPath(options: {
  isServeMode: boolean
  userDataPath: string
  appData: string
  home: string
  fallback: string
  env?: NodeJS.ProcessEnv
  platform?: NodeJS.Platform
}): string {
  const env = options.env ?? process.env
  const expected = env[SERVE_USER_DATA_PATH_ENV]
  // Consume the expectation so hosted terminals cannot inherit stale profile fences.
  delete env[SERVE_USER_DATA_PATH_ENV]
  const profile = resolveDesktopProfile({
    requested: options.userDataPath,
    fallback: options.fallback,
    appData: options.appData,
    home: options.home,
    expected: options.isServeMode ? expected : undefined,
    platform: options.platform
  })
  if (!profile) {
    throw new Error('The Yang Office profile points to an Orca profile.')
  }
  if (!profile.matchesExpected) {
    throw new Error(
      `[serve] orca serve chose the profile at ${expected}, but this launch resolved ${profile.path}; refusing to start so it cannot touch another profile's running Orca.`
    )
  }
  return profile.path
}
