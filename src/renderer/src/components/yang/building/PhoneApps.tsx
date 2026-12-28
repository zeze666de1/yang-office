import { useState } from 'react'
import { appStoreActions } from '@/store/actions'
import { GameArt, type GameArtName } from '../illustration'
import { Key } from '../cube/Keys'
import { LeisureControl } from '../engines/Leisure'
import { openChange, openLayout } from '../studio'
import type { Cube } from '../cube/navigation'
import type { Action } from './places'

type App = readonly [
  Action | 'schedule' | 'settings' | 'layout' | 'closet' | 'idea',
  string,
  GameArtName
]
const apps = [
  ['projects', '项目大厅', 'project'],
  ['people', '摇人办', 'department'],
  ['delivery', '成品柜', 'file'],
  ['art', '画张图', 'design'],
  ['knowledge', '翻档案', 'book'],
  ['growth', '工牌册', 'people'],
  ['closet', '造型室', 'wand'],
  ['layout', '布置房间', 'build'],
  ['idea', '我有想法', 'pen'],
  ['discovery', '今日捡宝', 'spark'],
  ['gear', '装技能', 'gear'],
  ['wiring', '接应用', 'tool'],
  ['engines', '换引擎', 'engine'],
  ['ledger', '算账房', 'cost'],
  ['maintenance', '报个修', 'build'],
  ['life', '茶水间', 'coffee'],
  ['gallery', '翻稿灯箱', 'image'],
  ['bench', '工作桌', 'work'],
  ['work', '文件和终端', 'bag'],
  ['schedule', '日程', 'clock'],
  ['settings', '设置', 'settings']
] as const satisfies readonly App[]

const rooms: Record<string, GameArtName> = {
  boss: 'home',
  lobby: 'lift',
  project: 'project',
  delivery: 'file',
  tea: 'coffee',
  drawing: 'design',
  equipment: 'gear',
  engine: 'engine',
  wiring: 'tool',
  manager: 'map',
  hr: 'people',
  finance: 'cost',
  discovery: 'spark',
  knowledge: 'book',
  maintenance: 'build',
  production: 'wand',
  quality: 'audit',
  design: 'image'
}

export function PhoneApps({
  go,
  places,
  visit,
  close
}: Pick<Cube, 'go' | 'places' | 'visit' | 'close'>) {
  const [walk, change] = useState(false)
  const launch = (act: App[0]) => {
    if (act === 'layout') {
      close()
      openLayout()
    } else if (act === 'closet') {
      go('growth', { subject: 'closet' })
    } else if (act === 'idea') {
      close()
      openChange({ kind: 'software', id: 'yang-office', label: '杨氏楼' }, { intent: 'make' })
    } else if (act === 'schedule') {
      close()
      appStoreActions.openAutomationsPage()
    } else if (act === 'settings') {
      close()
      appStoreActions.openSettingsPage()
    } else {
      go(act)
    }
  }
  const tile =
    'ga-press flex min-w-0 flex-col items-center justify-start gap-1 rounded-lg p-1.5 text-center text-xs font-semibold hover:bg-accent'
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center gap-1">
        <Key
          icon="work"
          pressed={!walk}
          onClick={() => change(false)}
          className={walk ? '' : 'ga-button px-3 text-(--yang-ink)'}
        >
          直接办
        </Key>
        <Key
          icon="lift"
          pressed={walk}
          onClick={() => change(true)}
          className={walk ? 'ga-button px-3 text-(--yang-ink)' : ''}
        >
          去现场
        </Key>
        {walk ? (
          <Key icon="map" className="ml-auto" onClick={() => go('elevator')}>
            全楼地图
          </Key>
        ) : (
          <Key icon="plus" className="ml-auto" onClick={() => go('welcome')}>
            开张和补人
          </Key>
        )}
      </div>
      {walk ? (
        <>
          <p className="mb-1 px-1 text-xs text-muted-foreground">点门牌出发，到场后再开工。</p>
          <div className="grid grid-cols-3 gap-1">
            {places.map((p) => (
              <button
                key={p.id}
                type="button"
                className={tile}
                onClick={() => visit(p)}
                title={p.note}
                aria-label={`去${p.title}`}
              >
                <span className="ga-slot p-1.5">
                  <GameArt name={rooms[p.key] ?? 'department'} size={34} />
                </span>
                <span className="line-clamp-2 wrap-anywhere">{p.title}</span>
                <span className="text-xs font-normal text-muted-foreground">{p.level}</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <LeisureControl compact />
          <div className="grid grid-cols-3 gap-1">
            {apps.map(([act, label, icon]) => (
              <button type="button" className={tile} key={act} onClick={() => launch(act)}>
                <span className="ga-slot p-1.5">
                  <GameArt name={icon} size={38} />
                </span>
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </>
  )
}
