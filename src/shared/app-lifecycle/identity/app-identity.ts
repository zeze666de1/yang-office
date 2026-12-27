export const DESKTOP_PRODUCT_NAME = 'Yang Office'
export const DESKTOP_APP_ID = 'com.yanggroup.office'
export const DESKTOP_PROTOCOL = 'yang-office'
export const DESKTOP_DEV_PROFILE = 'yang-office-dev'
export const DESKTOP_HOME_DIR = '.yang-office'
// The legacy hook installer and uninstaller both mutate the upstream user's agent settings.
export const MANAGE_SHARED_ORCA_HOOKS = false
// This fork has no upstream analytics service or install-time consent flow.
export const UPSTREAM_ANALYTICS = false
// Keep manual repository links available without interrupting office work.
export const UPSTREAM_STAR_PROMPTS = false

// Cloud callbacks and CLI links still use Orca's wire format. Only our scheme is registered.
export function isDesktopProtocol(protocol: string): boolean {
  return protocol === `${DESKTOP_PROTOCOL}:` || protocol === 'orca:'
}

export type AppIdentity = {
  name: string
  isDev: boolean
  devLabel: string | null
  devBranch: string | null
  devWorktreeName: string | null
  devRepoRoot: string | null
  dockBadgeLabel: string | null
}
