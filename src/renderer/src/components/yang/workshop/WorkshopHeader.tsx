import { Cable, Gem, Hammer, Pin, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { trialRooms, workerLabel } from './trial-rooms'
import { Choice, hint, row } from '../company/elements'
import { setShortcut, type Shortcut, type WorkshopStation } from './preferences'
import type { Workshop, WorkshopItem } from './use-workshop'
import { ShelfTools } from './ShelfTools'

const stations = [
  ['gear', '装备间', Hammer],
  ['wiring', '接线间', Cable],
  ['discovery', '捡宝台', Gem]
] as const

type Props = {
  store: Workshop
  station: WorkshopStation
  shortcuts: Shortcut[]
  byId: Map<string, WorkshopItem>
  go: (next: WorkshopStation, id?: string) => void
  choose: (next: WorkshopStation, id?: string) => void
  changePerson: (id: string) => void
  changeRoom: (id: string) => void
  onProject: (id: string) => void
  onPerson: (id: string) => void
}
export function WorkshopHeader({
  store,
  station,
  shortcuts,
  byId,
  go,
  choose,
  changePerson,
  changeRoom,
  onPerson,
  onProject
}: Props) {
  const { bot, company, loading, threadId, room } = store
  const people = company.people.filter((p) => p.seated)
  const options = trialRooms(company.groups).map(({ id, label }): [string, string] => [id, label])

  return (
    <div
      className="yw-cabinet relative space-y-3 overflow-hidden rounded-xl border p-3"
      data-station={station}
    >
      <nav aria-label="工坊里的房间" className={row}>
        {stations.map(([key, title, Icon]) => (
          <Button
            key={key}
            size="sm"
            variant={key === station ? 'secondary' : 'ghost'}
            aria-pressed={key === station}
            onClick={() => go(key)}
          >
            <Icon />
            {title}
          </Button>
        ))}
        <Button
          size="sm"
          className="ml-auto"
          variant="ghost"
          onClick={store.refresh}
          aria-label="刷新"
        >
          <RefreshCw />
          <span>刷新</span>
        </Button>
      </nav>
      <div className="yw-pickers grid min-w-0 gap-2">
        {people.length > 0 ? (
          <Choice
            label="谁在工作台前"
            value={bot?.id ?? ''}
            options={people.map((p) => [p.id, workerLabel(p)])}
            onChange={(id) => {
              choose(station)
              changePerson(id)
            }}
          />
        ) : (
          <p className={hint}>还没读到在岗员工。</p>
        )}
        {options.length > 0 ? (
          <Choice
            label="在哪个群试"
            value={threadId ?? room?.id ?? ''}
            options={options}
            onChange={changeRoom}
          />
        ) : (
          <p className={hint}>没有可用群时，可在单聊试用。</p>
        )}
      </div>
      <ShelfTools
        station={station}
        store={store}
        onProject={onProject}
        onPerson={onPerson}
        onReport={(id) => go('discovery', id)}
      />
      {!!shortcuts.length && bot && (
        <div className={`${row} border-t pt-2`}>
          <span className={hint}>手边</span>
          {shortcuts.map((c) =>
            byId.has(c.id) ? (
              <Button
                key={c.id}
                variant="outline"
                size="xs"
                className="max-w-full"
                onClick={() => go(c.station, c.id)}
              >
                <Pin />
                <span className="truncate">{c.title}</span>
              </Button>
            ) : (
              !loading && (
                <Button
                  key={c.id}
                  variant="ghost"
                  size="xs"
                  className="max-w-full"
                  onClick={() => setShortcut(bot.id, c, null)}
                >
                  <span className="truncate">{c.title} · 未读到，移除标记</span>
                </Button>
              )
            )
          )}
        </div>
      )}
    </div>
  )
}
