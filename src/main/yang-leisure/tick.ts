import type { AutomationService } from '../automations/automation-service'
import type { Store } from '../persistence/loading-store/store'
import type { OrcaRuntimeService } from '../runtime/orca-runtime'

// The scheduler also runs in plain Node. Only a verified desktop host can register a receiver.
type LeisureTick = (runtime: OrcaRuntimeService, service: AutomationService) => void
export const leisureTicks = new WeakMap<Store, LeisureTick>()
