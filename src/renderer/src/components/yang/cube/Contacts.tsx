import { Input } from '@/components/ui/input'
import { GameArt } from '../illustration'
import GrowthPortrait from '../growth/Portrait'
import { statusNames } from '../scene/floor'
import { usePicture } from '../building/use-picture'
import { departmentFor, deskNames } from '../building/places'
import { labelFor, matches, shortTime, type Cube } from './navigation'
import { Hint, Key } from './Keys'

type Props = { cube: Cube; query: string; write: (query: string) => void }

function Search({
  query,
  write,
  label,
  placeholder
}: Omit<Props, 'cube'> & { label: string; placeholder: string }) {
  return (
    <div className="ga-input flex items-center gap-1 px-2 py-1">
      <GameArt name="search" size={23} />
      <Input
        aria-label={label}
        surface="embedded"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
            event.currentTarget.blur()
          }
        }}
        placeholder={placeholder}
        value={query}
        onChange={(e) => write(e.target.value)}
        className="mx-1 h-8 min-w-0 flex-1"
      />
      {query && <Key icon="close" label="清空搜索" onClick={() => write('')} />}
    </div>
  )
}

function Resume({ cube }: { cube: Cube }) {
  const { last, current, chat, close } = cube
  const title = last && labelFor(last, cube)
  const more = current?.desk && current.desk !== 'chat' ? deskNames[current.desk] : undefined
  if (!title && !more) {
    return null
  }
  return (
    <div className="flex items-center gap-1 rounded-lg bg-accent/60 px-1">
      {last && title && (
        <button
          type="button"
          className="ga-press flex min-w-0 flex-1 items-center gap-1 px-1 py-2 text-left text-sm"
          onClick={() => chat(last)}
        >
          <GameArt name="pin" size={24} />
          <b className="min-w-0 truncate">接着聊 · {title}</b>
        </button>
      )}
      {more && (
        <Key icon="back" onClick={close}>
          回{more}
        </Key>
      )}
    </div>
  )
}

function NewDelivery({ cube }: { cube: Cube }) {
  const row = cube.fresh[0]
  const picture = usePicture(row)
  if (!row) {
    return null
  }
  return (
    <div className="ga-scroll flex items-center gap-1 px-3 py-2">
      <button
        type="button"
        className="ga-press flex min-w-0 flex-1 items-center gap-2 text-left"
        onClick={() => cube.go('gallery', { itemId: row.id, projectId: row.room })}
        title={`打开新交付 · ${row.filename}`}
      >
        {picture?.url ? (
          <img className="size-11 shrink-0 rounded-md object-contain" alt="" src={picture.url} />
        ) : (
          <GameArt name="file" size={39} />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs text-muted-foreground">
            {row.author} · {shortTime(row.recorded)} 交付
          </span>
          <b className="block truncate">{row.filename}</b>
        </span>
      </button>
      <Key icon="bag" onClick={() => cube.open({ page: 'letters' })}>
        新件 {cube.fresh.length}
      </Key>
    </div>
  )
}

function Waiting({ cube }: { cube: Cube }) {
  const {
    waiting,
    inbox: { requests }
  } = cube
  const { questions } = cube
  const total = requests.length + waiting.length + questions.length
  const first = requests[0] ?? questions[0] ?? waiting[0]
  if (!first) {
    return <NewDelivery cube={cube} />
  }
  return (
    <button
      type="button"
      className="ga-button ga-press flex w-full items-center gap-2 px-3 py-1.5 text-left text-(--yang-ink)"
      onClick={() =>
        cube.open({
          page: 'letters',
          answer: total === 1 ? (requests[0]?.id ?? questions[0]?.id) : undefined
        })
      }
    >
      <GameArt name="cubeMail" size={46} />
      <span className="min-w-0 flex-1">
        <b className="block truncate">
          {first.name} {requests.length || questions.length ? '等你回话' : '有事项更新'}
        </b>
        <span className="block text-xs">
          待答 {requests.length + questions.length}
          {waiting.length > 0 && ` · ${waiting.length} 位同事有事项`}
        </span>
      </span>
      <GameArt name="answer" size={27} />
      拆信
    </button>
  )
}

export function Recent({
  cube,
  query,
  write,
  only,
  setOnly
}: Props & { only: boolean; setOnly: (only: boolean) => void }) {
  const { groups, growth, go, chat, visit, places, open } = cube
  const isMatch = matches(query)
  const all = cube.rooms
  const rooms = all.filter(
    (r) => (!only || r.unread) && isMatch([r.title, r.by, r.text, ...r.working].join(' '))
  )
  const colleagues = [...growth.values()].filter((p) =>
    isMatch(`${cube.names.get(p.id) ?? p.name} ${p.department} ${p.role}`)
  )
  const unread = all.filter((r) => r.unread).length
  return (
    <div className="space-y-2 text-sm">
      <Resume cube={cube} />
      {!query && !only && <Waiting cube={cube} />}
      <Search
        query={query}
        write={write}
        label="搜索群聊"
        placeholder="找群、话题、同事或最新一句"
      />
      <div className="flex flex-wrap items-center gap-1">
        <b className="mr-auto pl-1">最近的群聊</b>
        {(unread > 0 || only) && (
          <Key
            icon="bell"
            pressed={only}
            onClick={() => setOnly(!only)}
            className={only ? 'bg-accent' : ''}
          >
            未读 {unread}
          </Key>
        )}
        <Key icon="plus" onClick={() => go('projects')}>
          建群和分工
        </Key>
      </div>
      {rooms.map((r) => {
        const site = places.find((p) => p.projectId === r.group)
        const group = groups.find((g) => g.id === r.group)
        const members =
          r.group === r.room
            ? group?.members
            : group?.threads?.find((t) => t.id === r.room)?.members
        const text =
          r.text || (r.by ? '有新内容，点开看原文' : `${members?.length ?? 0} 人 · 去说第一句`)
        return (
          <div key={r.room} className="yo-contact !my-1" data-cube-room={r.room}>
            <button
              type="button"
              className="ga-press flex min-w-0 flex-1 items-center gap-2 py-1 text-left"
              onClick={() => chat({ kind: 'room', id: r.room })}
            >
              <GameArt
                name={r.unread ? 'cubeMail' : r.group === r.room ? 'group' : 'chat'}
                size={40}
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline gap-1">
                  {r.unread && (
                    <b className="rounded-md bg-(--yang-gold) px-1 text-xs text-(--yang-ink)">新</b>
                  )}
                  <b className="min-w-0 flex-1 truncate">{r.title}</b>
                  <small className="text-muted-foreground">{shortTime(r.at)}</small>
                </span>
                <span className="line-clamp-2 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
                  {r.by && `${r.by} · `}
                  {text}
                </span>
                {!!r.working.length && (
                  <span className="flex items-center gap-1 text-xs font-semibold">
                    <GameArt name="gear" size={18} />
                    <span className="truncate">{r.working.join('、')} 正在忙</span>
                  </span>
                )}
              </span>
            </button>
            {site && (
              <Key
                icon="lift"
                onClick={() => visit(site)}
                className="flex-col gap-0"
                label={`到场 · ${site.title}`}
              >
                到场
              </Key>
            )}
          </div>
        )
      })}
      {!rooms.length && (
        <Hint
          icon={only ? 'cubeOk' : 'group'}
          title={query ? '没找到这条消息' : only ? '未读都看完了' : '还没有群聊'}
        >
          {query ? (
            <Key icon="back" onClick={() => write('')}>
              清空搜索
            </Key>
          ) : only ? (
            <Key icon="chat" onClick={() => setOnly(false)}>
              看全部
            </Key>
          ) : (
            <Key icon="plus" onClick={() => go(growth.size ? 'projects' : 'welcome')}>
              {growth.size ? '叫上同事建个群' : '先请一班人来'}
            </Key>
          )}
        </Hint>
      )}
      <div className="flex items-center justify-between pl-1">
        <b>直接找人</b>
        <Key icon="people" onClick={() => open({ page: 'people' })}>
          翻通讯录
        </Key>
      </div>
      <div className="grid grid-cols-3 gap-1">
        {colleagues.slice(0, query ? undefined : 6).map((p) => (
          <button
            key={p.id}
            type="button"
            className="ga-press flex min-w-0 flex-col items-center gap-1 rounded-lg py-1 hover:bg-accent"
            aria-label={`私聊 · ${cube.names.get(p.id) ?? p.name}`}
            onClick={() => chat({ kind: 'dm', id: p.id })}
          >
            <GrowthPortrait person={p} growth={p} className="size-11" />
            <b className="max-w-full text-xs wrap-anywhere">{cube.names.get(p.id) ?? p.name}</b>
          </button>
        ))}
      </div>
      {!colleagues.length && (
        <Key icon="people" onClick={() => go('people')}>
          {query ? '换个名字试试，或看名册' : '安排工位'}
        </Key>
      )}
    </div>
  )
}

export function People({ cube, query, write }: Props) {
  const { places, visit, go, chat, growth, inbox, open, signals } = cube
  const isMatch = matches(query)
  const roster = [...growth.values()].filter((p) =>
    isMatch([cube.names.get(p.id) ?? p.name, p.department, p.role, ...p.interests].join(' '))
  )
  return (
    <div className="space-y-2">
      <Search
        query={query}
        write={write}
        label="找同事"
        placeholder="搜名字、部门、临时小精灵或拿手活"
      />
      <div className="flex items-center justify-between">
        <b className="pl-1 text-sm">通讯录 · {roster.length}</b>
        <Key icon="department" onClick={() => go('people')}>
          入职与转正
        </Key>
      </div>
      {roster.map((p) => {
        const room = departmentFor(places, p.id)
        const requests = inbox.requests.filter((r) => r.botId === p.id)
        const questions = cube.questions.filter((q) => q.botId === p.id)
        const active = signals.find(
          (s) =>
            s.workerIds?.includes(p.id) && p.rooms.some((r) => r.groupId === s.group && r.seated)
        )
        return (
          <article
            key={p.id}
            className="rounded-lg border border-input bg-card p-2 text-sm"
            data-cube-person={p.id}
          >
            <div className="flex items-center gap-1 max-[437px]:flex-wrap max-[437px]:justify-end">
              <button
                type="button"
                className="ga-press flex min-w-0 flex-1 items-center gap-2 text-left max-[437px]:basis-full"
                title={`翻工牌 · ${cube.names.get(p.id) ?? p.name}`}
                onClick={() => go('growth', { personId: p.id })}
              >
                <GrowthPortrait person={p} growth={p} className="size-12 shrink-0" />
                <span className="min-w-0">
                  <b className="block wrap-anywhere">{cube.names.get(p.id) ?? p.name}</b>
                  <span className="block text-xs wrap-anywhere text-muted-foreground">
                    {p.department} · {p.role}
                  </span>
                  <span className="block truncate text-xs">
                    {p.bubble ?? statusNames[p.status ?? ''] ?? p.mood}
                  </span>
                </span>
              </button>
              <Key
                icon="wand"
                label={`换装 · ${cube.names.get(p.id) ?? p.name}`}
                className="gap-0 min-[438px]:flex-col"
                onClick={() => go('growth', { personId: p.id, subject: 'closet' })}
              >
                换装
              </Key>
              {room && (
                <Key
                  icon="lift"
                  onClick={() => visit(room, p.id)}
                  label={`去找 · ${cube.names.get(p.id) ?? p.name}`}
                  className="gap-0 min-[438px]:flex-col"
                >
                  去找
                </Key>
              )}
              <Key
                icon="call"
                label={`私聊 · ${cube.names.get(p.id) ?? p.name}`}
                className="ga-button px-3 text-(--yang-ink)"
                onClick={() => chat({ kind: 'dm', id: p.id })}
              >
                私聊
              </Key>
            </div>
            {!!questions.length && (
              <Key
                icon="chat"
                onClick={() =>
                  open({
                    page: 'letters',
                    answer: questions.length === 1 ? questions[0].id : undefined
                  })
                }
              >
                群里有 {questions.length} 条追问
              </Key>
            )}
            {!!requests.length && (
              <Key icon="mail" onClick={() => open({ page: 'letters', answer: requests[0].id })}>
                有 {requests.length} 封信等你拆
              </Key>
            )}
            {active && (
              <button
                type="button"
                className="ga-press mt-1 flex w-full items-center gap-1 rounded-md bg-accent p-1 text-left text-xs"
                onClick={() => chat({ kind: 'room', id: active.room })}
              >
                <GameArt name="gear" size={21} />
                <span className="truncate">回项目现场引导 · {active.title}</span>
              </button>
            )}
          </article>
        )
      })}
      {!roster.length && (
        <Hint icon="people" title={query ? '通讯录里没找到' : '第一张工牌还空着'}>
          <Key icon={query ? 'back' : 'plus'} onClick={() => (query ? write('') : go('welcome'))}>
            {query ? '清空搜索' : '开张和补人'}
          </Key>
        </Hint>
      )}
    </div>
  )
}
