import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { badgeName } from '../company/badges'
import { Button } from '@/components/ui/button'
import { ChevronRight } from 'lucide-react'
import { GameArt } from '../illustration'
import { ChatRail } from './ChatRail'
import { keepComposerClear } from '../skin/chat-notifications'
import type { Company, OfficePerson } from '../company/roster'
import type { Growth } from '../growth/use-growth'
import GrowthPortrait from '../growth/Portrait'
import { findBotGroupRoom } from '../../../../../shared/bots/bot-group'
import { deskNames, type Destination, type Navigate, type Place } from './places'

const LifeCorner = lazy(() => import('../life'))
const WelcomePanel = lazy(() => import('../welcome'))
const HistoryPanel = lazy(() => import('../history'))
const Chat = lazy(() => import('../chat'))
const Engine = lazy(() => import('../engines'))
const Ledger = lazy(() => import('../engines').then((m) => ({ default: m.UsageLedger })))
const Knowledge = lazy(() => import('../knowledge'))
const CompanyPanel = lazy(() => import('../company'))
const GrowthPanel = lazy(() => import('../growth'))
const Delivery = lazy(() => import('../DeliveryDesk'))
const Workshop = lazy(() => import('../workshop'))
const Gallery = lazy(() => import('./Gallery'))
const Worktable = lazy(() => import('./Worktable'))

type Props = {
  place: Place
  company: Company
  people: OfficePerson[]
  growth: ReadonlyMap<string, Growth>
  target: Destination
  go: Navigate
  close: () => void
  update: (next: Destination) => void
  onProjectRoom: (groupId: string) => void
}
export default function Counter({
  company,
  place,
  people,
  growth,
  target,
  go,
  close,
  update,
  onProjectRoom
}: Props) {
  const { desk, personId, projectId, direct, entry, itemId } = target
  if (!desk) {
    return null
  }
  const fileGroupId = target.projectFiles ? place.projectId : undefined
  const roster = desk === 'ledger' ? company.people : people
  const actor = roster.find((p) => p.id === personId)
  const { groups } = company
  const room = projectId ? findBotGroupRoom(groups, projectId) : undefined
  const choosePerson = (id: string) => update({ ...target, personId: id || undefined })
  const person = (id: string) => go('call', { personId: id })
  const group = (id: string) => go('group', { projectId: id })
  const profile = (id: string) => go('growth', { personId: id })
  const unscoped = desk === 'knowledge' || desk === 'engines' || desk === 'ledger'
  const scope = { personId: actor?.id, projectId: room ? projectId : undefined }
  return (
    <section
      className="yo-desk flex min-h-0 min-w-0 flex-1"
      data-office-desk={desk}
      data-office-face={
        desk === 'chat' && actor && direct
          ? growth.get(actor.id)?.temporary
            ? 'fairy'
            : growth.get(actor.id)?.avatar
          : undefined
      }
    >
      {desk === 'chat' && (
        <ChatRail
          people={people}
          groups={groups}
          growth={growth}
          go={go}
          selectedPerson={direct ? personId : undefined}
          selectedGroup={direct ? undefined : room?.group.id}
        />
      )}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {desk !== 'chat' && (
          <header className="yo-desk-title flex flex-wrap items-center gap-2 border-b px-3 py-1.5 text-sm">
            <b className="truncate">
              {desk === 'company' && entry?.tab === 'maintenance' ? '工务间' : deskNames[desk]}
            </b>
            {unscoped && (
              <>
                <select
                  className="yo-select max-w-44"
                  value={actor?.id ?? ''}
                  aria-label="选择员工"
                  onChange={(e) => choosePerson(e.target.value)}
                >
                  <option value="">{desk === 'ledger' ? '全部员工' : '选择员工'}</option>
                  {roster.map((p) => (
                    <option key={p.id} value={p.id}>
                      {badgeName(p)}
                      {!p.name.includes(p.department) && ` · ${p.department}`}
                    </option>
                  ))}
                </select>
                <select
                  className="yo-select max-w-48"
                  value={room ? projectId : ''}
                  aria-label="选择项目群"
                  onChange={(e) => update({ ...target, projectId: e.target.value || undefined })}
                >
                  <option value="">{desk === 'ledger' ? '全部项目和单聊' : '选择项目群'}</option>
                  {groups.flatMap((g) => [
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>,
                    ...(g.threads ?? []).map((t, i) => (
                      <option key={t.id} value={t.id}>
                        {g.name} · {t.title || `话题 ${i + 1}`}
                      </option>
                    ))
                  ])}
                </select>
                {actor && (
                  <Button variant="ghost" size="xs" onClick={() => person(actor.id)}>
                    <GameArt name="chat" size={19} />
                    找本人
                  </Button>
                )}
              </>
            )}
            {(desk === 'knowledge' || (desk === 'growth' && actor)) && (
              <Button
                variant="outline"
                size="xs"
                onClick={() => go('history', { personId: actor?.id })}
              >
                <GameArt name="mail" size={19} />
                旧日来信
              </Button>
            )}
            {desk === 'growth' && actor && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => go('engines', { personId: actor.id })}
              >
                <GameArt name="engine" size={19} />
                引擎
              </Button>
            )}
            {desk === 'delivery' && (
              <Button variant="ghost" size="xs" onClick={() => go('gallery')}>
                <GameArt name="image" size={19} />
                翻稿灯箱
              </Button>
            )}
            {desk === 'ledger' && (
              <Button variant="ghost" size="xs" onClick={() => go('delivery')}>
                <GameArt name="trophy" size={19} />
                去成品柜
              </Button>
            )}
            {desk === 'discovery' && (
              <Button variant="ghost" size="xs" onClick={() => go('phone')}>
                <GameArt name="bell" size={19} />
                消息
              </Button>
            )}
            {desk === 'bench' && (
              <Button variant="ghost" size="xs" onClick={() => go('knowledge')}>
                <GameArt name="book" size={19} />
                找资料
              </Button>
            )}
            <Button variant="ghost" size="sm" className="ml-auto" onClick={() => go('elevator')}>
              <GameArt name="map" size={21} />
              全楼地图
            </Button>
          </header>
        )}
        <div
          ref={desk === 'chat' ? keepComposerClear : undefined}
          className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        >
          {desk === 'chat' && (
            <Chat
              personId={direct ? personId : undefined}
              projectId={direct ? undefined : projectId}
              onPerson={person}
              onProject={group}
              onClose={close}
            />
          )}
          {desk === 'history' && (
            <HistoryPanel
              company={company}
              personId={personId}
              onPerson={choosePerson}
              onChat={person}
              onProject={group}
            />
          )}
          {desk === 'company' && (
            <CompanyPanel
              key={JSON.stringify(entry)}
              entry={entry}
              onPerson={person}
              onProject={group}
              onProjectRoom={onProjectRoom}
            />
          )}
          {desk === 'growth' && (
            <GrowthPanel
              closet={target.subject === 'closet'}
              people={people}
              growth={growth}
              personId={personId}
              onSelect={choosePerson}
              onPerson={person}
              onProject={group}
              onCompany={(id) => go('people', { personId: id })}
              onInvite={(id) => go('projects', { personId: id })}
              onDelivery={(projectId, itemId) => go('gallery', { projectId, itemId })}
              onKnowledge={(id, projectId) => go('knowledge', { personId: id, projectId })}
              onTools={(id) => go('gear', { personId: id })}
            />
          )}
          {desk === 'knowledge' && (
            <Knowledge key={target.bookmark?.id} {...scope} bookmark={target.bookmark} />
          )}
          {desk === 'engines' && <Engine {...scope} />}
          {desk === 'ledger' && (
            <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto p-4">
              <div className="mx-auto max-w-4xl">
                <Ledger {...scope} />
              </div>
            </div>
          )}
          {desk === 'delivery' && (
            <Delivery key={fileGroupId} groupId={fileGroupId} onProject={group} onPerson={person} />
          )}
          {desk === 'gallery' && (
            <Gallery key={itemId ?? projectId} itemId={itemId} projectId={projectId} go={go} />
          )}
          {desk === 'bench' && (
            <Worktable
              key={[place.id, target.subject, projectId].join('/')}
              target={target}
              go={go}
              place={place}
            />
          )}
          {desk === 'welcome' && <WelcomePanel go={go} onClose={close} />}
          {desk === 'life' && (
            <LifeCorner
              people={people}
              onPerson={person}
              expanded
              growth={growth}
              onProfile={profile}
              onProject={group}
            />
          )}
          {(desk === 'wiring' || desk === 'discovery' || desk === 'gear') && (
            <Workshop
              go={go}
              key={[desk, itemId, personId, projectId].join(':')}
              station={desk}
              itemId={itemId}
              {...scope}
              onProject={group}
              onPerson={person}
            />
          )}
        </div>
        {desk === 'chat' && actor && direct && (
          <div className="yo-chat-foot flex items-center gap-2 border-t px-2 py-1 text-xs">
            <Button variant="ghost" size="xs" onClick={() => go('history', { personId: actor.id })}>
              <GameArt name="mail" size={19} />
              旧日来信
            </Button>
            <button
              type="button"
              className="flex min-w-0 items-center gap-1"
              onClick={() => profile(actor.id)}
            >
              <GrowthPortrait className="size-7" person={actor} growth={growth.get(actor.id)} />
              <b className="truncate">{badgeName(actor)}</b>
              <ChevronRight className="size-4" />
            </button>
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {growth.get(actor.id)?.mood ?? actor.department}
            </span>
            <Button size="xs" variant="ghost" onClick={() => go('engines', { personId: actor.id })}>
              <GameArt name="engine" size={19} />
              引擎
            </Button>
            <Button size="xs" variant="ghost" onClick={() => go('gear', { personId: actor.id })}>
              <GameArt name="gear" size={19} />
              装备
            </Button>
          </div>
        )}
      </div>
    </section>
  )
}
