import { join, resolve } from 'node:path'
import { DESKTOP_DEV_PROFILE, DESKTOP_PRODUCT_NAME } from './app-identity'
import {
  isPathInsideOrEqual,
  rebasePathInsideRoot,
  relativePathInsideRoot
} from '../../file-access/cross-platform-path'

export function upstreamProfileRoots(appData: string, home: string): string[] {
  const roots = ['Orca', 'orca', 'orca-dev', 'orca-dev-wt'].map((dir) => join(appData, dir))
  if (home) {
    roots.push(join(home, '.orca'))
  }
  return roots
}

export function isUpstreamProfile(path: string, roots: readonly string[], home: string): boolean {
  const candidate = resolve(path)
  // profileStateRoot maps the original shared-home server's per-machine profile back to ~/.orca.
  if (home && /^\.orca-[a-f0-9]{8}(?:\/|$)/i.test(relativePathInsideRoot(home, candidate) ?? '')) {
    return true
  }
  return roots.some((root) => isPathInsideOrEqual(root, candidate))
}

/** Select the requested spelling only. Before locking, resolve junctions in the startup path guard. */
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
  return isUpstreamProfile(override, upstreamProfileRoots(appData, home), home)
    ? defaultRoot
    : override
}
