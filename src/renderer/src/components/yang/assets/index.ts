import { useEffect, useSyncExternalStore } from 'react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { officeAssets } from './library'
import type { AssetLibrary } from './types'

export { officeAssets }
export { compatible } from './bindings'
export { assetTargetFor, registerWorkAsset, previewWorkAsset, installWorkAsset } from './work-order'
export type * from './types'

const idle = () => () => {}
const empty = () => 0

// Capture the library itself, even if two companies have the same revision.
function revisionReader(library: AssetLibrary) {
  return () => library.revision
}

/** Never mount a different company's library while the active profile is unknown. */
export function useOfficeAssetSnapshot() {
  const profile = useAppStoreKey('activeOrcaProfileId')
  const library = profile ? officeAssets(profile) : null
  const revision = useSyncExternalStore(
    library?.subscribe ?? idle,
    library ? revisionReader(library) : empty,
    empty
  )
  useEffect(() => {
    if (library) {
      void library.ready().catch(() => {
        // The room continues to render its original layers. An explicit import can retry.
      })
    }
  }, [library])
  return { library, revision }
}

// Keep the company handle stable for consumers whose cleanup cancels a preview.
// Render-time library queries can subscribe to the revision with useOfficeAssetSnapshot.
export function useOfficeAssets(): AssetLibrary | null {
  return useOfficeAssetSnapshot().library
}
