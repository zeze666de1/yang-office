// Separate from --user-data-dir: migrated companies can still use installed OS integration.
export function skipsWindowsRegistration(): boolean {
  return process.platform === 'win32' && process.argv.includes('--yang-office-no-registration')
}
