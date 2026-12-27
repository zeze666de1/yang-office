import { useEffect, useState } from 'react'
import { badgeName } from '../company/badges'
import { ContactRound, RefreshCw, UserPlus, Users } from 'lucide-react'
import { useBotPurposes } from '@/components/bots/use-bot-purposes'
import { botRefKey } from '@/lib/bot-hosts'
import { openBotFromSidebar } from '@/components/bots/BotRow'
import { revealBotUpNext } from '@/components/bots/bot-up-next-reveal'
import { useBotUpNextUnseen } from '@/lib/bot-up-next-unseen'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useCompany, type OfficePerson } from '../company/roster'
import { GameArt } from '../illustration'
import { Badge, statusLine } from './Badge'
import { Journeys, Works } from './Journal'
import { Personal, Locker, useFittingBadge } from './Locker'
import { Gear } from './Gear'
import { canBanter } from '../life/stories'
import { badgeSpecialty, type Growth } from './profile'
import GrowthPortrait from './Portrait'
import { refreshGrowth, useGrowth, useGrowthSource } from './use-growth'
import './growth.css'

export type GrowthPanelProps = {
  closet?: boolean
  people: OfficePerson[]
  personId?: string
  growth?: ReadonlyMap<string, Growth>
  onPerson: (id: string) => void
  onProject: (id: string) => void
  onCompany: (id?: string) => void
  onInvite?: (id: string) => void
  onDelivery?: (projectId: string, itemId: string) => void
  onTools?: (personId: string) => void
  onKnowledge?: (personId: string, projectId?: string) => void
  onSelect?: (id: string) => void
}

function Album({
  growth: all,
  personId,
  onSelect,
  closet,
  ...routes
}: GrowthPanelProps & { growth: ReadonlyMap<string, Growth> }) {
  const { groups, groupsLoaded, bots, state, problem } = useCompany()
  const source = useGrowthSource()
  const purposes = useBotPurposes(state === 'ready')
  const specialty = (p: Growth) =>
    badgeSpecialty(p, purposes.get(botRefKey({ id: p.id, hostId: 'local' })))
  const [selected, setSelected] = useState(personId)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState(false)
  const [pinned, setPinned] = useState<string>()
  const [page, turn] = useState(closet ? 'closet' : 'works')
  const { badgeFor, setPreview } = useFittingBadge()
  const roster = [...all.values()]
  const id = onSelect ? personId : selected
  const card = id ? all.get(id) : roster[0]
  const bot = bots.find((b) => b.id === card?.id)
  const suggestions = useBotUpNextUnseen(state === 'ready' && bot ? bot : null)
  const twin = pinned ? all.get(pinned) : undefined
  const term = query.trim().toLocaleLowerCase()
  const visible = roster.filter(
    (p) =>
      (!filter || (p.seated && canBanter(p))) &&
      [
        badgeName(p),
        p.id,
        p.department,
        specialty(p) ?? '',
        p.role,
        p.trait,
        ...p.interests,
        ...p.rooms.map((r) => r.name)
      ].some((label) => label.toLocaleLowerCase().includes(term))
  )
  function select(next: string) {
    setSelected(next)
    onSelect?.(next)
  }
  useEffect(() => {
    refreshGrowth()
  }, [])
  const compare = card && twin && card.id !== twin.id
  return (
    <section
      className="yang-growth scrollbar-sleek min-h-0 min-w-0 flex-1 overflow-y-auto text-sm"
      aria-label="员工工牌"
    >
      <div className="mx-auto max-w-5xl space-y-3 p-3">
        <header className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto flex items-center gap-2 text-base font-semibold">
            <ContactRound className="size-4" />
            全员合照{roster.length ? ` · ${roster.length}` : ''}
          </h2>
          <Button size="sm" variant="outline" onClick={() => routes.onCompany()}>
            <UserPlus />
            请人入职
          </Button>
          <Button size="sm" variant="ghost" onClick={() => refreshGrowth()}>
            <RefreshCw />
            刷新作品
          </Button>
        </header>
        {problem && (
          <p role="alert" className="text-xs text-destructive">
            {problem}
          </p>
        )}
        {state !== 'ready' && (
          <p className="text-xs text-muted-foreground" role="status">
            {state === 'loading' ? '正在翻名册…' : '员工目录暂未连上，状态待核。'}
          </p>
        )}
        {source.problem && (
          <p role="status" className="text-xs text-muted-foreground">
            {source.problem}
          </p>
        )}
        {state === 'ready' && !roster.length && <p>合照还空着，先请一位同事进楼吧。</p>}
        {roster.length > 0 && (
          <>
            <div className="flex flex-wrap gap-2">
              <Input
                value={query}
                className="h-8 min-w-28 flex-1"
                placeholder="搜名字、部门、项目或专长"
                aria-label="查找员工"
                onChange={(event) => setQuery(event.target.value)}
              />
              <Button
                size="sm"
                aria-pressed={filter}
                variant={filter ? 'secondary' : 'outline'}
                onClick={() => setFilter((v) => !v)}
              >
                只看暂无活动
              </Button>
              {card && roster.length > 1 && (
                <Button
                  variant={twin ? 'secondary' : 'outline'}
                  size="sm"
                  aria-pressed={!!twin}
                  onClick={() => setPinned(twin ? undefined : card.id)}
                >
                  <Users />
                  {twin ? '结束对比' : '并排看两人'}
                </Button>
              )}
            </div>
            <div
              className="scrollbar-sleek flex gap-1 overflow-x-auto pb-1"
              role="group"
              aria-label="同事合照"
            >
              {visible.map((p) => (
                <Button
                  key={p.id}
                  variant={card?.id === p.id ? 'secondary' : 'ghost-inset'}
                  size="sm"
                  aria-pressed={card?.id === p.id}
                  className="h-auto min-h-12 max-w-52 shrink-0 justify-start text-left"
                  onClick={() => select(p.id)}
                >
                  <GrowthPortrait person={p} growth={p} className="size-10" />
                  <span className="min-w-0">
                    <b className="block truncate">{badgeName(p)}</b>
                    <span className="flex min-w-0 text-xs text-muted-foreground">
                      <span className="truncate">{p.department}</span>
                      {(p.status || p.bubble || !p.seated) && (
                        <span className="max-w-full shrink-0 truncate"> · {statusLine(p)}</span>
                      )}
                    </span>
                  </span>
                </Button>
              ))}
              {!visible.length && (
                <Button
                  size="xs"
                  variant="link"
                  onClick={() => {
                    setQuery('')
                    setFilter(false)
                  }}
                >
                  没找到，看看所有人
                </Button>
              )}
            </div>
            {!card && <p role="status">这位同事暂时不在名册里。选一张工牌再看。</p>}
            {card && twin && !compare && (
              <p className="text-xs text-muted-foreground">
                已经留住 {badgeName(twin)} 的工牌，再点一位同事就能并排看。
              </p>
            )}
            {card &&
              (compare && twin ? (
                <div className="yang-grow-pair">
                  <Badge specialty={specialty(twin)} card={twin} compact {...routes} />
                  <Badge specialty={specialty(card)} card={card} compact {...routes} />
                </div>
              ) : (
                <div className="yang-grow-book" data-styling={page === 'closet'}>
                  <Badge
                    specialty={specialty(card)}
                    card={page === 'closet' ? badgeFor(card) : card}
                    {...routes}
                  />
                  <Tabs key={card.id} value={page} onValueChange={turn} className="min-w-0">
                    <div className="scrollbar-sleek overflow-x-auto pb-1">
                      <TabsList aria-label="翻工牌" className="min-w-full" size="sm">
                        <TabsTrigger value="works">作品</TabsTrigger>
                        <TabsTrigger value="closet">
                          <GameArt name="wand" size={21} />
                          造型室
                        </TabsTrigger>
                        <TabsTrigger value="friends">交情</TabsTrigger>
                        <TabsTrigger value="gear">装备</TabsTrigger>
                        <TabsTrigger value="personal">喜好</TabsTrigger>
                      </TabsList>
                    </div>
                    <TabsContent value="works">
                      <div className="space-y-3">
                        {!source.rows && !source.problem && (
                          <p role="status" className="text-xs text-muted-foreground">
                            正在翻成品柜…
                          </p>
                        )}
                        {bot && suggestions > 0 && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openBotFromSidebar(bot, () => revealBotUpNext(bot.id))}
                          >
                            看看这位同事的 {suggestions} 条新建议
                          </Button>
                        )}
                        <Works card={card} {...routes} />
                        <div className="flex flex-wrap gap-2 border-t pt-3">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => (routes.onInvite ?? routes.onCompany)(card.id)}
                          >
                            邀入项目
                          </Button>
                          {card.rooms
                            .filter((r) => r.seated && !r.archived)
                            .slice(0, 2)
                            .map((room) => (
                              <Button
                                className="max-w-full"
                                key={room.id}
                                size="sm"
                                variant="ghost"
                                onClick={() => routes.onProject(room.id)}
                              >
                                <span className="truncate">{room.name}</span>
                              </Button>
                            ))}
                        </div>
                      </div>
                    </TabsContent>
                    <TabsContent value="friends">
                      {!groupsLoaded && (
                        <p className="mb-2 text-xs text-muted-foreground">项目群尚未读全。</p>
                      )}
                      <Journeys card={card} all={all} groups={groups} select={select} {...routes} />
                    </TabsContent>
                    <TabsContent value="gear">
                      <Gear card={card} onProject={routes.onProject} onTools={routes.onTools} />
                    </TabsContent>
                    <TabsContent value="personal">
                      <Personal
                        card={card}
                        bot={bot}
                        onKnowledge={routes.onKnowledge}
                        onDelivery={routes.onDelivery}
                      />
                    </TabsContent>
                    <TabsContent value="closet">
                      <Locker card={card} onPreview={setPreview} />
                    </TabsContent>
                  </Tabs>
                </div>
              ))}
          </>
        )}
      </div>
    </section>
  )
}

function ReadGrowth(props: GrowthPanelProps) {
  const growth = useGrowth(props.people)
  return <Album {...props} growth={growth} />
}

export default function GrowthPanel(props: GrowthPanelProps) {
  return props.growth ? <Album {...props} growth={props.growth} /> : <ReadGrowth {...props} />
}
