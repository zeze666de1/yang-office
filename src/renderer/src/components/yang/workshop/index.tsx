import { WorkshopHeader } from './WorkshopHeader'
import { useMemo, useState } from 'react'
import { Pin } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { hint, row } from '../company/elements'
import { Bench, ItemIcon } from './Bench'
import { improvement } from './improvement'
import { useWorkshopChoices, type WorkshopStation } from './preferences'
import { useWorkshopItems, type Workshop } from './use-workshop'
import type { Destinations } from './Workpad'
import './workshop.css'

export type { WorkshopItem, WorkshopStation } from './use-workshop'
export type WorkshopPanelProps = Destinations & {
  station?: WorkshopStation
  itemId?: string
  personId?: string
  projectId?: string
}

export default function WorkshopPanel(props: WorkshopPanelProps) {
  const [personId, setPerson] = useState(props.personId)
  const [projectId, setRoom] = useState(props.projectId)
  const [station, setStation] = useState<WorkshopStation>(props.station ?? 'gear')
  const [picked, setPicked] = useState(props.itemId)
  return (
    <WorkshopView
      key={JSON.stringify([personId, projectId])}
      {...props}
      personId={personId}
      projectId={projectId}
      station={station}
      itemId={picked}
      choose={(next, item) => {
        setStation(next)
        setPicked(item)
      }}
      changePerson={setPerson}
      changeRoom={setRoom}
    />
  )
}

type ViewProps = WorkshopPanelProps & {
  station: WorkshopStation
  choose: (station: WorkshopStation, id?: string) => void
  changePerson: (id: string) => void
  changeRoom: (id: string) => void
}

function WorkshopView(props: ViewProps) {
  const store = useWorkshopItems(props.personId, props.projectId, true)
  return <WorkshopContent {...props} store={store} />
}

export function WorkshopContent({
  store,
  station,
  itemId,
  choose,
  changePerson,
  changeRoom,
  go: navigate,
  onPerson,
  onProject
}: ViewProps & { store: Workshop }) {
  const { bot, items, loading, problems } = store
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(36)
  const [filter, setFilter] = useState('全部')
  const choices = useWorkshopChoices(bot?.id)
  const modes = useMemo(() => new Map(choices.map((choice) => [choice.id, choice.mode])), [choices])
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items])
  const ideas = useMemo(
    () =>
      new Map(
        items.flatMap((item) => {
          const idea =
            item.station === station && modes.get(item.id) !== 'off' && improvement(item, bot?.id)
          return idea ? [[item.id, idea] as const] : []
        })
      ),
    [items, bot?.id, station, modes]
  )
  const filters =
    station === 'gear'
      ? ['全部', '技能', '插件', '常用', '暂搁']
      : station === 'wiring'
        ? ['全部', '待处理', '常用', '暂搁']
        : ['全部', '常用', '暂搁']
  if (ideas.size || filter === '改进') {
    filters.splice(1, 0, '改进')
  }
  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    const order = (id: string) => (modes.get(id) === 'pin' ? 0 : 1)
    return items
      .filter((item) => {
        if (item.station !== station) {
          return false
        }
        const mode = modes.get(item.id)
        if (filter === '暂搁' ? mode !== 'off' : mode === 'off') {
          return false
        }
        if (filter === '常用' && mode !== 'pin') {
          return false
        }
        if (filter === '改进' && !ideas.has(item.id)) {
          return false
        }
        if (filter === '待处理' && !item.unavailable && !item.needsOwner) {
          return false
        }
        if ((filter === '技能' || filter === '插件') && item.kind !== filter) {
          return false
        }
        return (
          !query ||
          [item.title, item.description, item.source, item.detail]
            .join(' ')
            .toLowerCase()
            .includes(query)
        )
      })
      .sort(
        (a, b) =>
          Number(!!a.retired) - Number(!!b.retired) ||
          (station === 'discovery'
            ? (b.report?.post.sequence ?? 0) - (a.report?.post.sequence ?? 0)
            : 0) ||
          order(a.id) - order(b.id) ||
          Number(b.adopted) - Number(a.adopted) ||
          Number(!!b.history?.length) - Number(!!a.history?.length) ||
          Number(!!a.unavailable) - Number(!!b.unavailable)
      )
  }, [items, filter, modes, search, station, ideas])
  const selected = itemId ? byId.get(itemId) : visible[0]
  const go = (next: WorkshopStation, id?: string) => {
    choose(next, id)
    setSearch('')
    setLimit(36)
    setFilter(id && modes.get(id) === 'off' ? '暂搁' : '全部')
  }
  const shortcuts = choices.filter((c) => c.mode === 'pin' || !byId.has(c.id))
  return (
    <div
      className="yw-shell scrollbar-sleek min-h-0 flex-1 overflow-y-auto"
      data-testid="yang-workshop"
    >
      <div className="mx-auto grid max-w-6xl min-w-0 gap-3 p-3">
        <WorkshopHeader
          {...{
            store,
            station,
            shortcuts,
            byId,
            go,
            choose,
            changePerson,
            changeRoom,
            onProject,
            onPerson
          }}
        />
        {!!problems.length && (
          <p role="status" className={hint}>
            {problems.join(' ')}
          </p>
        )}
        <div className="yw-arrangement grid min-w-0 items-start gap-3">
          <section className="min-w-0 space-y-2">
            <Input
              aria-label="找工具或回帖"
              placeholder={station === 'discovery' ? '搜日期、来源或回帖' : '搜名称、用途或来源'}
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setLimit(36)
                choose(station)
              }}
            />
            <div className="flex flex-wrap items-center gap-1">
              {filters.map((label) => (
                <Button
                  key={label}
                  size="xs"
                  variant={label === filter ? 'secondary' : 'ghost'}
                  aria-pressed={label === filter}
                  onClick={() => {
                    choose(station)
                    setFilter(label)
                    setLimit(36)
                  }}
                >
                  {label === '改进' ? `改进 · ${ideas.size}` : label}
                </Button>
              ))}
              <span className={`${hint} ml-auto`}>{visible.length} 件</span>
            </div>
            <div className="yw-shelf scrollbar-sleek min-w-0 space-y-1 overflow-y-auto rounded-lg border bg-card p-1 text-card-foreground">
              {!visible.length && (
                <p className={`${hint} p-3`}>
                  {loading ||
                  (station === 'discovery' &&
                    !!store.main &&
                    !store.news.data &&
                    !store.newsProblem)
                    ? '正在打开工具柜…'
                    : search
                      ? '没找到，试试换个关键词。'
                      : filter === '常用'
                        ? '点一件工具，再点「挂在手边」。'
                        : filter === '暂搁'
                          ? '这里还没收起东西。'
                          : station === 'discovery'
                            ? '这页没找到发现岗回帖。'
                            : '当前范围还没读到匹配项。'}
                </p>
              )}
              {visible.slice(0, limit).map((item) => (
                <Button
                  key={item.id}
                  size="sm"
                  variant={item.id === selected?.id ? 'secondary' : 'ghost-inset'}
                  data-current={item.id === selected?.id}
                  aria-pressed={item.id === selected?.id}
                  className="h-auto w-full min-w-0 justify-start text-left"
                  onClick={() => choose(station, item.id)}
                >
                  <ItemIcon item={item} />
                  <span className="my-2 min-w-0 flex-1">
                    <span className="block truncate">{item.title}</span>
                    <span className="mt-1 block truncate text-xs font-normal text-muted-foreground">
                      {item.adopted ? '同轮有采用 · ' : item.called ? '调用完成 · ' : ''}
                      {item.detail}
                    </span>
                  </span>
                  {modes.get(item.id) === 'pin' && <Pin />}
                </Button>
              ))}
              {visible.length > limit && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="w-full"
                  onClick={() => setLimit(limit + 36)}
                >
                  再看一批
                </Button>
              )}
            </div>
          </section>
          {selected && selected.station === station ? (
            <Bench
              key={selected.id}
              item={selected}
              store={store}
              setting={choices.find((c) => c.id === selected.id)}
              opened={itemId === selected.id}
              plan={ideas.get(selected.id)}
              go={navigate}
              selectPerson={(id) => {
                choose(station, selected.id)
                changePerson(id)
              }}
              onPerson={onPerson}
              onProject={onProject}
            />
          ) : (
            itemId &&
            !loading && (
              <div className={`${row} rounded-lg border p-3 text-xs`}>
                当前来源没有读到这件物品，已收起操作。
                <Button size="xs" variant="outline" onClick={() => go(station)}>
                  回到展架
                </Button>
              </div>
            )
          )}
        </div>
        {store.channel.data?.hasEarlier && station !== 'discovery' && (
          <Button variant="ghost" size="sm" onClick={() => void store.channel.loadEarlier()}>
            查更早的群内试用
          </Button>
        )}
      </div>
    </div>
  )
}
