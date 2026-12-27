import { useState } from 'react'
import { Building2, ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createNonSecureContextUuid } from '../../../../../../shared/identifiers/non-secure-context-uuid'
import { Choice, Field } from '../../company/elements'
import { RoomLayers } from '../../rooms/RoomLayers'
import {
  commitSpace,
  floorChoices,
  redoSpace,
  spaceHistory,
  undoSpace,
  useSpace
} from '../../space'
import type { Space, SpaceEdit, SpaceResult } from '../../space'
import type { Place } from '../places'

type Props = {
  current: Place
  places: Place[]
  show: (level: string) => void
}

const historyFor = (space: Space) => ({ ...spaceHistory(), revision: space.revision })

const templates: [string, string][] = [
  ['common', '协作办公室'],
  ['design', '设计工作室'],
  ['production', '生产间'],
  ['knowledge', '资料室'],
  ['service', '服务办公室'],
  ['quality', '复核室'],
  ['finance', '财务室'],
  ['discovery', '研究室']
]

export function Expansion({ current, places, show }: Props) {
  const [open, toggle] = useState(false)
  const [mode, select] = useState('floor')
  const [name, write] = useState('')
  const [room, pick] = useState(current.parent?.id ?? current.id)
  const [floor, move] = useState('')
  const [template, useTemplate] = useState('common')
  const [department, link] = useState('independent')
  const [message, say] = useState('')
  const space = useSpace()
  const floors = floorChoices(space)
  const options = places.filter((p) => !p.projectId && !['lobby', 'project'].includes(p.id))
  const selected = options.find((p) => p.id === room) ?? options[0]
  const departments = places.filter((p) => p.departmentId && p.id.startsWith('dept/'))
  const target = floors.find((f) => f.id === floor) ?? floors[0]
  const history = historyFor(space)
  const floorName = name.trim() || `${5 + space.floors.length} 楼`
  const destination = mode === 'floor' ? floorName : target.title

  function report(result: SpaceResult, text: string) {
    if (!result.ok) {
      say(result.error)
      return
    }
    write('')
    say(text)
  }

  function apply() {
    let edit: SpaceEdit
    if (mode === 'floor') {
      edit = { type: 'addFloor', title: floorName }
    } else if (mode === 'room') {
      edit = {
        type: 'addRoom',
        office: {
          id: `office/${createNonSecureContextUuid()}`,
          title: name.trim(),
          key: template,
          floorId: target.id,
          departmentId: department === 'independent' ? undefined : department
        }
      }
    } else {
      edit = { type: 'moveRoom', roomId: selected.id, floorId: target.id }
    }
    const result = commitSpace(edit, space)
    if (result.ok) {
      move(mode === 'floor' ? (result.space.floors.at(-1)?.id ?? '') : target.id)
      if (mode === 'floor') {
        select('room')
      }
    }
    report(result, `已更新 · ${destination}`)
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        <Building2 />
        扩建与搬迁
        <ChevronDown />
      </Button>
      {open && (
        <form
          className="mb-2 flex-col rounded-md border bg-card p-2 text-card-foreground"
          onSubmit={(event) => {
            event.preventDefault()
            apply()
          }}
        >
          <div className="grid w-full gap-2">
            <Choice
              label="准备做什么"
              value={mode}
              options={[
                ['floor', '加一层楼'],
                ['room', '增设办公室'],
                ['move', '搬迁现有房间']
              ]}
              onChange={(next) => {
                select(next)
                write('')
                say('')
              }}
            />
            {mode === 'move' ? (
              <Choice
                label="要搬的房间"
                value={selected.id}
                options={options.map((p) => [p.id, `${p.level} · ${p.title}`])}
                onChange={pick}
              />
            ) : (
              <Field label={mode === 'floor' ? '楼层名称' : '办公室名称'}>
                <Input
                  maxLength={48}
                  value={name}
                  placeholder={mode === 'floor' ? floorName : '例如 设计二室'}
                  onChange={(event) => write(event.target.value)}
                />
              </Field>
            )}
            {mode !== 'floor' && (
              <Choice
                label="所在楼层"
                value={target.id}
                options={floors.map((f) => [f.id, `${f.code} · ${f.title}`])}
                onChange={move}
              />
            )}
            {mode === 'room' && (
              <>
                <Choice
                  label="所属部门"
                  value={department}
                  options={[
                    ['independent', '共享办公室'],
                    ...departments.map((p): [string, string] => [p.departmentId!, p.title])
                  ]}
                  onChange={link}
                />
                <Choice label="房型" value={template} options={templates} onChange={useTemplate} />
                <span className="relative isolate block aspect-[3/2] w-full overflow-hidden rounded">
                  <RoomLayers roomKey={template} />
                </span>
              </>
            )}
            <Button
              type="submit"
              size="sm"
              disabled={
                !!history.problem ||
                (mode === 'move' && selected.level === target.title) ||
                (mode === 'room' && !name.trim())
              }
            >
              {mode === 'floor' ? '加一层楼' : mode === 'room' ? '增设办公室' : '搬到这一层'}
            </Button>
          </div>
          <span className="flex w-full flex-wrap">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!history.canUndo}
              onClick={() => report(undoSpace(), '已撤销上次布置')}
            >
              撤销
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={!history.canRedo}
              onClick={() => report(redoSpace(), '已恢复上次布置')}
            >
              重做
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => show(target.title)}>
              去看这层
            </Button>
          </span>
          <span role="status" className="text-xs">
            {history.problem || message}
          </span>
        </form>
      )}
    </>
  )
}
