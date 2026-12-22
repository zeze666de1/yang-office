import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import { botGroupRoomLabel } from '@/lib/bot-group-room-label'
import type { BotGroup } from '../../../../../shared/bots/bot-group'
import { deliveryLinks } from '../chat/room-receipts'
import { Choice } from '../company/elements'
import type { Company } from '../company/roster'
import { GameArt } from '../illustration'
import { roomRows } from '../workshop/history'
import { dateLabel } from './reader'

type Room = { id: string; group: BotGroup; threadId?: string; label: string }
type Props = { company: Company; botId: string; onProject: (id: string) => void }

function Receipts({ room, botId, onProject }: Omit<Props, 'company'> & { room: Room }) {
  const [problem, error] = useState<string | null>(null)
  const [count, more] = useState(4)
  const { data, loadEarlier } = useBotGroupTranscript(room.group, room.threadId, true, error)
  if (problem || !data) {
    return <p role="status">{problem ? '原群记录还没核实。可以直接回群翻看。' : '正在核对原群…'}</p>
  }
  // Only point back to explicit links in existing, unrevoked turns. Never follow a path from the archive.
  const posts = roomRows(data, room.id)
    .filter(({ turn }) => turn.botId === botId && deliveryLinks(turn).length)
    .sort((a, b) => b.post.sequence - a.post.sequence)
  return (
    <>
      {posts.length ? (
        <>
          <p>原群里有文件链接，文件能否取用以原件为准。</p>
          {posts.slice(0, count).map(({ post, turn }) => (
            <Button
              key={turn.operationId}
              variant="outline"
              className="h-auto justify-start whitespace-normal py-2 text-left"
              size="xs"
              onClick={() => onProject(room.id)}
            >
              <GameArt name="attach" size={20} />
              {dateLabel(post.createdAt)} · 第 {post.sequence} 条 · 回群取件
            </Button>
          ))}
        </>
      ) : (
        <p>这页没找到这位同事发的文件链接。</p>
      )}
      {posts.length > count ? (
        <Button variant="outline" size="xs" onClick={() => more(count + 4)}>
          再看几条
        </Button>
      ) : (
        data.hasEarlier && (
          <Button variant="outline" size="xs" onClick={loadEarlier}>
            往前翻一页
          </Button>
        )
      )}
    </>
  )
}

export function Groups({ company, botId, onProject }: Props) {
  const [selected, choose] = useState('')
  const [check, verify] = useState(false)
  const rooms: Room[] = []
  for (const group of company.groups) {
    for (const item of [group, ...(group.threads ?? [])]) {
      if (item.members.some((m) => m.botId === botId)) {
        const threadId = item.id === group.id ? undefined : item.id
        rooms.push({
          group,
          id: item.id,
          threadId,
          label: threadId ? `${group.name} · ${botGroupRoomLabel(group, threadId)}` : group.name
        })
      }
    }
  }
  const active = rooms.find((r) => r.id === selected) ?? rooms[0]
  return (
    <section className="ga-panel yh-note">
      <div className="yh-controls">
        <GameArt name="group" size={26} />
        <h3>原群与话题</h3>
      </div>
      {active ? (
        <>
          <Choice
            label="一起工作过的地方"
            value={active.id}
            options={rooms.map((r) => [r.id, r.label])}
            onChange={(id) => {
              choose(id)
              verify(false)
            }}
          />
          <div className="yh-controls">
            <Button size="sm" variant="outline" onClick={() => onProject(active.id)}>
              回原群
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-expanded={check}
              onClick={() => verify(!check)}
            >
              {check ? '收起交付' : '找交付链接'}
            </Button>
          </div>
          {check && <Receipts key={active.id} room={active} botId={botId} onProject={onProject} />}
        </>
      ) : (
        <p>{company.groupsLoaded ? '没找到这位同事所在的群。' : '还在核对群和话题…'}</p>
      )}
    </section>
  )
}
