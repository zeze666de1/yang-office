// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { readBotGroupsOnHost } from '@/lib/bot-group-catalog-snapshot'
import { useAppStore } from '@/store'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import type { KnowledgeRequest } from '../../../../../shared/yang-knowledge'
import { withRoomSources } from '../chat/room-sources'
import { currentDirectory } from '../company/directory-store'

vi.mock('@/lib/bot-group-catalog-snapshot', () => ({ readBotGroupsOnHost: vi.fn() }))

it('resolves the checkout before using a method that may have been withdrawn', async () => {
  const group: BotGroup = {
    id: 'room',
    name: '核样',
    hostId: 'local',
    revision: 1,
    folder: 'room',
    folderWorkspaceId: 'workspace',
    createdAt: 1,
    members: [{ botId: 'maker', sessionId: 'seat' }],
    replyMode: { kind: 'mentions' }
  }
  const activeOrcaProfileId = useAppStore.getState().activeOrcaProfileId
  const slow = Promise.withResolvers<void>()
  const projectId = 'repo:sample'
  const item = { sourceId: 'guide', title: '门距方法', reference: 'one', text: '先扣通道' }
  let granted = true
  const yangKnowledge = vi.fn(async ({ action }: KnowledgeRequest) => {
    if (action === 'bookmarks') {
      return { action, items: [] }
    }
    if (action === 'methods') {
      return { action, items: granted ? [item] : [], unavailable: 0 }
    }
    return { action, sources: granted ? [{ id: item.sourceId }] : [] }
  })
  try {
    vi.mocked(readBotGroupsOnHost).mockReturnValue([group])
    useAppStore.setState({ activeOrcaProfileId: 'local-room-access' })
    vi.stubGlobal('api', {
      yangKnowledge,
      projects: {
        async listHostSetups() {
          await slow.promise
          return [{ projectId, hostId: 'local', setupState: 'ready', path: 'F:/sample' }]
        }
      }
    })
    const request = {
      directory: currentDirectory(),
      group,
      team: [{ id: 'maker', name: '小砚' }],
      personId: 'maker',
      projectId,
      addressed: '@小砚 核对门距',
      intent: '核对门距'
    }
    const pending = withRoomSources(request)
    expect(yangKnowledge).not.toHaveBeenCalled()
    granted = false
    slow.resolve()
    const draft = await pending
    expect(draft).toContain('本群项目目录')
    expect(draft).not.toContain(item.text)
    granted = true
    expect(await withRoomSources(request)).toContain(item.text)
  } finally {
    slow.resolve()
    vi.unstubAllGlobals()
    useAppStore.setState({ activeOrcaProfileId })
  }
})
