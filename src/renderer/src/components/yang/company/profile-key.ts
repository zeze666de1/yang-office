import { useAppStore } from '@/store'
import { DEFAULT_LOCAL_ORCA_PROFILE_ID } from '../../../../../shared/orca-profiles/orca-profiles'

// Full app windows share web storage. Keep the original key only for its original owner.
export function companyKey(key: string, profile = useAppStore.getState().activeOrcaProfileId) {
  if (!profile) {
    throw new Error('正在核对当前公司。')
  }
  return profile === DEFAULT_LOCAL_ORCA_PROFILE_ID ? key : `${key}/${encodeURIComponent(profile)}`
}
