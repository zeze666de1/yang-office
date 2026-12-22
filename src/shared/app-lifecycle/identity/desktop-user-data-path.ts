import { join, resolve } from 'node:path'
import { DESKTOP_DEV_PROFILE, DESKTOP_PRODUCT_NAME } from './app-identity'
import { isPathInsideOrEqual, rebasePathInsideRoot } from '../../file-access/cross-platform-path'
import { isSameUserDataPath } from '../../remote-runtime/serve-supervisor/serve-user-data-path'

export function isUpstreamProfile(path: string, appData: string, home: string): boolean {
  const roots = ['Orca', 'orca', 'orca-dev', 'orca-dev-wt'].map((dir) => join(appData, dir))
  if (home) {
    roots.push(join(home, '.orca'))
  }
  const candidate = resolve(path)
  return roots.some(
    (root) => isPathInsideOrEqual(root, candidate) || isSameUserDataPath(candidate, root)
  )
}

export function desktopUserDataPath(
  isDev: boolean,
  appData: string,
  home: string,
  override?: string
): string {
  const defaultRoot = join(appData, isDev ? DESKTOP_DEV_PROFILE : DESKTOP_PRODUCT_NAME)
  if (!override) {
    return defaultRoot
  }
  // Older dev runners pass a worktree-specific profile. Keep that isolation under our namespace.
  if (isDev) {
    const worktree = rebasePathInsideRoot(
      resolve(override),
      join(appData, 'orca-dev-wt'),
      join(appData, `${DESKTOP_DEV_PROFILE}-wt`)
    )
    if (worktree) {
      return worktree
    }
  }
  return isUpstreamProfile(override, appData, home) ? defaultRoot : override
}
