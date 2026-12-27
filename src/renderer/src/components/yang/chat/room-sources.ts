import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { botGroupAudience } from '../../../../../shared/bots/bot-group-mentions'
import { normalizeRuntimePathForComparison } from '../../../../../shared/file-access/cross-platform-path'
import {
  getProjectIdentityKey,
  isRepoKeyedProjectId
} from '../../../../../shared/project/host-setup/project-host-setup-projection'
import type { ProjectHostSetup } from '../../../../../shared/project/project-types'
import {
  registeredPath,
  type Directory,
  type Member,
  type ProjectLink
} from '../../../../../shared/yang-company/directory'
import { currentDirectory } from '../company/directory-store'
import { getKnowledgeContext } from '../knowledge/context'
import type { LessonOrigin } from '../growth/lesson-origin'

/** Stable, display-only project-room directions for a native project order. */
export function projectRoomContext(
  group: Pick<BotGroup, 'id' | 'name'>,
  projectId?: string | null
) {
  const roomName = group.name.trim().replaceAll('@', '＠') || '未命名项目房'
  const linked = projectId?.trim()
  return [
    `项目房：${roomName}（groupId=${group.id}）`,
    linked ? `关联项目：${linked}` : null,
    '项目委托板和项目现场是房间入口，仅供定位。'
  ]
    .filter((line): line is string => Boolean(line))
    .join('\n')
}

type Assignment = {
  group: BotGroup
  team: readonly Member[]
  personId: string
  lesson?: LessonOrigin
  addressed: string
  directory: Directory
  projectId?: string | null
  projectRoom?: boolean
  taskId?: string
  intent: string
  previousText?: string
  signal?: AbortSignal
}

// Orca promotes repo → git → github without changing a registration's repoId.
// A pinned checkout must never expand to sibling clones sharing the promoted identity.
export function localProjectLink(link: ProjectLink, setups: readonly ProjectHostSetup[]) {
  const { projectId, projectSource } = link
  if (!projectId) {
    return undefined
  }
  const local = setups.filter(
    (s) =>
      s.hostId === 'local' &&
      !s.connectionId &&
      (!s.executionHostId || s.executionHostId === 'local') &&
      !s.runtimeOwnerEnvironmentId &&
      s.setupState === 'ready' &&
      s.projectId &&
      registeredPath.safeParse(s.path).success
  )
  let matches = local.filter((s) => s.projectId === projectId)
  if (projectSource) {
    const key = normalizeRuntimePathForComparison(projectSource.path)
    matches = local.filter(
      (s) => s.repoId === projectSource.repoId && normalizeRuntimePathForComparison(s.path) === key
    )
  } else if (isRepoKeyedProjectId(projectId)) {
    const original = local.filter(
      (s) => s.repoId && getProjectIdentityKey({ id: s.repoId }) === projectId
    )
    if (original.length) {
      matches = original
    }
  }
  const first = matches[0]
  if (!first || matches.some((s) => s.projectId !== first.projectId)) {
    return undefined
  }
  const unique = first.repoId && matches.every((s) => s.repoId === first.repoId)
  // Multiple spellings of one Windows path are fine. A single registration
  // claiming distinct locations is ambiguous, even for a legacy repo: link.
  const byPath = new Map(matches.map((s) => [normalizeRuntimePathForComparison(s.path), s.path]))
  if (unique && byPath.size !== 1) {
    return undefined
  }
  const binding: ProjectLink = {
    projectId: first.projectId,
    projectSource:
      projectSource ?? (unique ? { repoId: first.repoId, path: first.path } : undefined)
  }
  return { binding, paths: [...byPath.values()] }
}

// Resolve only the local checkouts of the project selected in Orca's project picker.
// Do not change a bot's own default workspace or enroll a directory from the message.
async function projectLocation(id: string, saved: ProjectLink | undefined) {
  const setups = await window.api.projects.listHostSetups()
  const original = saved && localProjectLink(saved, setups)
  const link =
    id === saved?.projectId || id === original?.binding.projectId
      ? original
      : localProjectLink({ projectId: id }, setups)
  const paths = link?.paths.map((path) => `\`${path}\``) ?? []
  return paths.length ? `本群项目目录 · ${paths.join('、')}` : null
}

// Both a written instruction and a project order draw on the same local method and references.
export async function withRoomSources({
  group,
  team,
  personId,
  lesson,
  addressed,
  directory,
  projectId: selected,
  projectRoom = false,
  taskId,
  intent,
  previousText,
  signal
}: Assignment) {
  const saved = directory.projects.find((p) => p.groupId === group.id)
  const projectId = selected === undefined ? saved?.projectId : selected
  const linked = projectId && group.hostId === 'local' && !group.remoteMembers?.length
  const location = linked ? await projectLocation(projectId, saved).catch(() => null) : null
  const checkDirectory = () => {
    signal?.throwIfAborted()
    if (currentDirectory() !== directory) {
      throw new Error('组织设置刚有变化，请重新核对。')
    }
  }
  checkDirectory()
  // A lesson already includes the owner's choice of excerpts, including an explicit opt-out.
  if (lesson) {
    const { reviewLesson } = await import('../growth/review-lesson')
    addressed = await reviewLesson(
      addressed,
      directory,
      group,
      taskId ?? group.id,
      localProjectLink,
      lesson
    )
  }
  const context = lesson
    ? null
    : await getKnowledgeContext({
        personId,
        projectId: group.id,
        taskId,
        intent,
        previousText,
        signal,
        audience: 'project'
      }).catch(() => null)
  checkDirectory()
  const shared = [
    projectRoom ? projectRoomContext(group, projectId) : null,
    linked ? (location ?? '原项目未连接，涉及原稿先问我。') : null,
    context?.text.replaceAll('@', '＠')
  ]
    .filter((line) => line && !addressed.includes(line))
    .join('\n\n')
  if (!shared) {
    return addressed
  }
  // A citation must never add a second @mention or turn an unaddressed post into a different job.
  const combined = `${addressed}\n\n${shared}`
  if (combined.length > 100000) {
    return addressed
  }
  const after = botGroupAudience(combined, group, team)
  return after.length === 1 && after[0] === personId ? combined : addressed
}
