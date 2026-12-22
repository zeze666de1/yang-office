import { useState } from 'react'
import { useBotGroupTranscript } from '@/components/bots/use-bot-group-transcript'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { useCompany, type Company } from '../company/roster'
import { GameArt } from '../illustration'
import { PaperNotice } from '../workshop/PaperNotice'
import { usePaperIndicator } from '../workshop/paper-alert'
import { useWorkshopSettings } from '../workshop/preferences'
import { headOffice } from '../workshop/use-workshop'
import { roomRows } from '../workshop/history'
import type { Cube } from './navigation'
import { changes, editions, filters, reports, sortFeed, tools, type Filter } from './feed'
import { Story } from './Story'
import { Hint, Key } from './Keys'

const empty: Record<Filter, string> = {
  all: '楼里还没新动静',
  tool: '这段对话还没找到借用单或试用单',
  change: '暂时没有人员和项目变动',
  image: '图稿还没送到',
  adopted: '还没有实际采用的版本',
  report: '还没读到发现岗的简报'
}

function Album({
  cube,
  company,
  filter,
  id,
  head
}: {
  cube: Cube
  company: Company
  filter: Filter
  id?: string
  head?: string
}) {
  const [limit, show] = useState(8)
  const [error, setError] = useState<string | null>(null)
  const [older, loading] = useState(false)
  const preferences = useWorkshopSettings()
  const paper = usePaperIndicator()
  const peers = company.people
    .filter(
      (p) =>
        p.seated &&
        company.state === 'ready' &&
        company.bots.some((b) => b.id === p.id && !b.paused)
    )
    .map((p) => p.id)
  const {
    inbox: { deliveries, deskLoaded, issues },
    groups,
    growth,
    go
  } = cube
  const recording = filter === 'tool' || filter === 'all' || filter === 'report'
  const selected = id ? findBotGroupRoom(groups, id) : null
  const { data, refresh, loadEarlier } = useBotGroupTranscript(
    selected?.group,
    selected?.threadId,
    !!selected && recording,
    setError
  )
  const rows = recording && data?.group.id === selected?.group.id ? roomRows(data, id) : []
  const engineers = new Set(
    [...growth.values()].filter((p) => p.departmentId === 'eng').map((p) => p.id)
  )
  const journal = id && id === head ? reports(rows, engineers) : []
  const list = sortFeed(
    [
      ...(filter === 'all' || filter === 'change' ? changes(cube, company.directory) : []),
      ...(filter === 'all' || filter === 'tool' ? tools(rows, deliveries, preferences) : []),
      ...(filter === 'all' || filter === 'image' || filter === 'adopted'
        ? editions(deliveries)
        : []),
      ...journal
    ],
    filter
  )
  const ready = !recording || !selected || !!data
  const receipt = filter === 'all' || filter === 'image' || filter === 'adopted'
  const latest = journal.reduce<number | null>(
    (at, row) => (at === null || row.at > at ? row.at : at),
    null
  )
  const failed = issues.length > 0 && receipt
  const general = groups.find(
    (g) => g.id === head && g.hostId === 'local' && !g.remoteMembers?.length
  )
  return (
    <div className="space-y-2">
      {(filter === 'report' || (filter === 'all' && paper)) && (
        <PaperNotice
          mode={filter === 'report' ? 'news' : 'group'}
          reportAt={ready && !error && selected && id === head ? (latest ?? paper?.at) : paper?.at}
          onRoom={general ? () => cube.chat({ kind: 'room', id: general.id }) : undefined}
          onDiscovery={() => go('discovery', { projectId: head })}
        />
      )}
      {recording && !ready && !error && (
        <p role="status" className="text-xs">
          正在翻原群记录…
        </p>
      )}
      {error && (
        <Hint icon="cubeError" title="这段群记录没读全">
          <Key icon="back" onClick={refresh}>
            再读一遍
          </Key>
        </Hint>
      )}
      {failed && (
        <p className="text-xs wrap-anywhere" role="alert">
          {issues.join(' ')}
        </p>
      )}
      {filter === 'report' && !head && (
        <Hint icon="cubeError" title="还没认出总办群">
          <Key icon="group" onClick={() => go('projects')}>
            核对总办群
          </Key>
        </Hint>
      )}

      {list.slice(0, limit).map((card) => (
        <Story card={card} cube={cube} key={card.id} peers={peers} />
      ))}
      {!list.length && !error && ready && !failed && filter !== 'report' && (
        <Hint
          icon={filter === 'tool' ? 'gear' : 'image'}
          title={receipt && !deskLoaded ? '正在打开成品柜…' : empty[filter]}
        >
          {filter === 'tool' ? (
            <Key icon="gear" onClick={() => go('gear', { projectId: id })}>
              去装备间
            </Key>
          ) : filter === 'image' ? (
            <Key icon="design" onClick={() => go('art')}>
              画张图
            </Key>
          ) : (
            <Key icon="chat" onClick={() => cube.open({ page: 'recent' })}>
              看看群里
            </Key>
          )}
        </Hint>
      )}
      {list.length > limit && (
        <Key icon="book" className="w-full" onClick={() => show(limit + 8)}>
          再翻一页
        </Key>
      )}
      {recording && !!data?.hasEarlier && (
        <Key
          icon="clock"
          className="w-full"
          disabled={older}
          onClick={async () => {
            loading(true)
            setError(null)
            await Promise.resolve(loadEarlier()).finally(() => loading(false))
          }}
        >
          {older ? '正在翻…' : '读更早的群记录'}
        </Key>
      )}
      {filter === 'report' && !!head && !journal.length && (
        <div className="flex justify-center gap-1">
          <Key icon="group" onClick={() => cube.chat({ kind: 'room', id: head })}>
            回总办群
          </Key>
        </div>
      )}
    </div>
  )
}

export default function News({
  cube,
  filter,
  choose,
  topic,
  setTopic
}: {
  cube: Cube
  filter: Filter
  choose: (v: Filter) => void
  topic: string
  setTopic: (v: string) => void
}) {
  const company = useCompany()
  const head = headOffice(company)?.id
  const rooms = cube.rooms
  const last = cube.last?.kind === 'room' ? cube.last.id : cube.current?.projectId
  const focus = rooms.find((r) => r.room === (topic || last))?.room ?? head ?? rooms[0]?.room
  const id = filter === 'report' ? head : focus
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        <GameArt name="image" size={34} />
        <b className="min-w-0 flex-1 text-base">他们又捣鼓啥了</b>
        <Key icon="file" onClick={() => cube.go('delivery')}>
          成品柜
        </Key>
      </div>
      <div className="flex flex-wrap gap-0.5" aria-label="动态分类">
        {filters.map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={filter === v}
            className={
              filter === v
                ? 'ga-button ga-press rounded-md px-2 py-2 text-xs font-semibold text-(--yang-ink)'
                : 'ga-press rounded-md px-2 py-2 text-xs hover:bg-accent'
            }
            onClick={() => choose(v)}
          >
            {label}
          </button>
        ))}
      </div>
      {(filter === 'all' || filter === 'tool') && !!rooms.length && (
        <div className="flex items-center gap-1 text-xs">
          <b>{filter === 'all' ? '试用单来源' : '查试用单'}</b>
          <Select value={focus} onValueChange={setTopic}>
            <SelectTrigger className="min-w-0 flex-1 overflow-hidden" aria-label="借用和试用来源">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {rooms.map((r) => (
                <SelectItem key={r.room} value={r.room}>
                  {r.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <Album
        key={`${filter}:${id}`}
        cube={cube}
        company={company}
        filter={filter}
        id={id}
        head={head}
      />
    </div>
  )
}
