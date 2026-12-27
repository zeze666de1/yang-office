import {
  getVersionChannel,
  normalizeTagToVersion
} from '../../../../../shared/updater/release-channel'
import type { WorkOrder } from './model'

export type Build = NonNullable<WorkOrder['reportedBuild']>

export function reportScreen() {
  const { innerWidth: width, innerHeight: height, devicePixelRatio: pixelRatio } = window
  return width > 0 && height > 0 && pixelRatio > 0 ? { width, height, pixelRatio } : undefined
}

export function screenLabel(screen: WorkOrder['reportedScreen']) {
  return screen && `${screen.width} × ${screen.height} · 像素比 ${screen.pixelRatio}`
}

export async function runningBuild(): Promise<Build | undefined> {
  try {
    const [raw, identity] = await Promise.all([
      window.api.updater.getVersion(),
      window.api.app.getIdentity().catch(() => null)
    ])
    const version = normalizeTagToVersion(raw)
    const channel = getVersionChannel(version)
    if (!version) {
      return undefined
    }
    const kind =
      typeof identity?.isDev !== 'boolean' || !channel
        ? 'unknown'
        : identity.isDev
          ? 'development'
          : channel === 'stable'
            ? 'stable'
            : 'candidate'
    return { version, kind }
  } catch {
    return undefined
  }
}

const labels = {
  development: '开发环境',
  candidate: '候选包',
  stable: '正式版号的运行包',
  unknown: '包类型待核实'
}

export function buildLabel(build?: Build) {
  return build ? `${build.version}（${labels[build.kind]}）` : '待核实'
}
