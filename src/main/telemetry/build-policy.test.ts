import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { getOrcaProfileDataFile } from '../../shared/orca-profiles/profile-state-storage-paths'
import { Store } from '../persistence/loading-store/store'
import { closeTestStores, createSqliteTestStore } from '../persistence/persistence-test-harness'
import { TELEMETRY_ENABLED } from './build-policy'

it('does not start the upstream transport even with an opted-in profile and official identity', async () => {
  const root = await mkdtemp(join(tmpdir(), 'office-consent-'))
  vi.stubGlobal('ORCA_BUILD_IDENTITY', 'stable')
  vi.stubGlobal('ORCA_POSTHOG_WRITE_KEY', 'test-only')
  try {
    const store = createSqliteTestStore(Store, {
      dataFile: getOrcaProfileDataFile('local-default', root)
    })
    store.updateSettings({
      telemetry: {
        optedIn: true,
        existedBeforeTelemetryRelease: false,
        installId: '11111111-1111-4111-8111-111111111111'
      }
    })
    const { initTelemetry, isTelemetryEnabled, shutdownTelemetry } = await import('./client')
    const scheduleStart = vi.fn()
    expect(TELEMETRY_ENABLED).toBe(false)
    initTelemetry(store, scheduleStart)
    expect(isTelemetryEnabled()).toBe(false)
    expect(scheduleStart).not.toHaveBeenCalled()
    await shutdownTelemetry()
  } finally {
    vi.unstubAllGlobals()
    await closeTestStores()
    await rm(root, { recursive: true, force: true })
  }
})
