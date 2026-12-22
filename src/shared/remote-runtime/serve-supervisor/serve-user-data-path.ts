import { realpathSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { isDefinitiveAbsence } from '../../errors/definitive-filesystem-absence'
import {
  isUpstreamProfile,
  upstreamProfileRoots
} from '../../app-lifecycle/identity/desktop-user-data-path'

/** Fence the Electron child to the CLI-resolved profile, preventing acquisition or messaging of another profile’s lock. */
export const SERVE_USER_DATA_PATH_ENV = 'ORCA_SERVE_USER_DATA_PATH'

// The profile and lock must be chosen before Electron readiness. Resolve each
// distinct directory once per decision, including a redirected parent of a new profile.
function canonicalUserDataPaths(
  paths: readonly string[],
  requireExisting?: string
): Map<string, string> {
  const known = new Map<string, string>()
  for (const path of paths) {
    const absolute = resolve(path)
    let current = absolute
    while (!known.has(current)) {
      try {
        known.set(current, realpathSync.native(current))
      } catch (error) {
        if (
          path === requireExisting ||
          !isDefinitiveAbsence(error) ||
          dirname(current) === current
        ) {
          throw error
        }
        current = dirname(current)
      }
    }
    known.set(path, join(known.get(current)!, relative(current, absolute)))
  }
  return known
}

function samePath(left: string, right: string, platform: NodeJS.Platform): boolean {
  return platform === 'win32' ? left.toLowerCase() === right.toLowerCase() : left === right
}

export function isSameUserDataPath(
  left: string,
  right: string,
  platform: NodeJS.Platform = process.platform
): boolean {
  try {
    const paths = canonicalUserDataPaths([left, right])
    return samePath(paths.get(left)!, paths.get(right)!, platform)
  } catch {
    return samePath(resolve(left), resolve(right), platform)
  }
}

/** Recovery requires the exact existing directory. Ordinary launches may
 * redirect an inherited upstream profile to their own checked default. */
export function resolveDesktopProfile(options: {
  requested: string
  appData: string
  home: string
  fallback?: string
  expected?: string
  platform?: NodeJS.Platform
}): { path: string; matchesExpected: boolean } | null {
  const { requested, appData, home, fallback, expected } = options
  const roots = upstreamProfileRoots(appData, home)
  const paths = canonicalUserDataPaths(
    [requested, ...roots, home, fallback ?? '', expected ?? ''].filter(Boolean),
    fallback ? undefined : requested
  )
  const protectedRoots = roots.map((root) => paths.get(root)!)
  const blocked = (path: string) =>
    isUpstreamProfile(path, roots, home) ||
    isUpstreamProfile(paths.get(path)!, protectedRoots, paths.get(home) ?? '')
  let selected = requested
  if (blocked(requested)) {
    if (!fallback || blocked(fallback)) {
      return null
    }
    selected = fallback
  }
  const canonical = paths.get(selected)!
  return {
    path: fallback ? selected : canonical,
    matchesExpected:
      !expected || samePath(canonical, paths.get(expected)!, options.platform ?? process.platform)
  }
}
