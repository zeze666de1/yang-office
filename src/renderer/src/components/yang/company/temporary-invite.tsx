import { useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { OfficeHire } from './office-hire'
import { staffLabel } from '../works/identity'
import { callBotGroupRpc } from '@/lib/bot-group-rpc'
import { refreshBotHostGroups } from '@/lib/bot-group-list'
import {
  botGroupRoomMembers,
  BotGroupUpdate,
  type BotGroup
} from '../../../../../shared/bots/bot-group'
import type { Bot } from '../../../../../shared/bot-types'
import {
  cardOf,
  projectOf,
  saveCard,
  type Directory
} from '../../../../../shared/yang-company/directory'
import { commitDirectory, currentDirectory } from './directory-store'
import { checkRoom } from './native-group'
import { Choice, explain, hint, Problem, row } from './elements'
import type { Company } from './roster'

export const temporaryPurpose =
  '按本项目分工帮忙。先借用成熟做法，核实材料和版号，直接回原话题说发现了什么、哪里能取件。可以有不同意见，别替搭档编回答。'

export function registerTemporary(made: Bot, dept?: string | null) {
  const directory = currentDirectory()
  if (made.hostId !== 'local' || directory.cards.some((c) => c.botId === made.id)) {
    throw new Error('请在原员工的工牌上核实聘用方式。')
  }
  const departmentId = directory.departments.find((d) => d.id === dept)?.id ?? null
  commitDirectory(
    directory,
    saveCard(directory, [made], {
      ...cardOf(directory, made),
      departmentId,
      position: 'member',
      employment: 'temporary'
    })
  )
  return currentDirectory()
}

async function invite(room: BotGroup, person: Bot, directory: Directory) {
  const { group } = await checkRoom(room, directory, AbortSignal.timeout(6000))
  if (
    person.hostId !== group.hostId ||
    person.paused ||
    cardOf(directory, person).employment !== 'temporary' ||
    projectOf(directory, group).archivedAt ||
    group.members.some((m) => m.botId === person.id)
  ) {
    throw new Error('工位或成员已变化，请回原群核实。')
  }
  const change = BotGroupUpdate.parse({
    groupId: group.id,
    revision: group.revision,
    botIds: [...group.members.map((m) => m.botId), person.id]
  })
  const { group: saved } = await callBotGroupRpc<{ group: BotGroup }>(
    group,
    'bots.groups.update',
    change
  )
  await refreshBotHostGroups(group.hostId)
  const rooms = botGroupRoomMembers(saved)
  const sessions = rooms.map((members) => members.find((m) => m.botId === person.id)?.sessionId)
  if (
    saved.id !== group.id ||
    !sessions.every(Boolean) ||
    new Set(sessions).size !== rooms.length
  ) {
    throw new Error('原群暂未读到独立工位，请先核对群成员。')
  }
}

export function TemporaryInvite({
  company,
  room,
  disabled,
  onDirectory
}: {
  company: Company
  room: BotGroup
  disabled: boolean
  onDirectory: (next: Directory) => void
}) {
  const [creating, setCreating] = useState(false)
  const [candidate, setCandidate] = useState('-')
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string | null>(null)
  const lock = useRef(false)
  const saved = projectOf(company.directory, room)
  const candidates = company.people.filter(
    (p) => p.profile.employment === 'temporary' && !room.members.some((m) => m.botId === p.id)
  )
  const person = company.bots.find(
    (bot) => bot.id === candidate && candidates.some((c) => c.id === bot.id)
  )
  const blocked = disabled || pending || !!company.problem || room.members.length >= 32
  const original = useRef({ directory: company.directory, revision: room.revision })
  function join(bot: Bot, newHire: boolean) {
    if (lock.current || (!newHire && blocked)) {
      return
    }
    lock.current = true
    setPending(true)
    setMessage('')
    setError(null)
    async function attach() {
      const directory = newHire ? registerTemporary(bot) : company.directory
      if (newHire) {
        if (
          company.directory !== original.current.directory ||
          room.revision !== original.current.revision ||
          disabled
        ) {
          throw new Error('项目资料或状态已变化，请稍后从候场名单接入。')
        }
        onDirectory(directory)
      }
      await invite(room, bot, directory)
      setCandidate('-')
      const label = staffLabel(company, bot.id) ?? bot.name
      setMessage(`${label} 已加入，原群和各话题分别保留会话。`)
    }
    return attach()
      .catch((err: unknown) => {
        setError(`${newHire ? '员工已创建，请核实工牌与群成员，勿重复入职。' : ''}${explain(err)}`)
      })
      .finally(() => {
        lock.current = false
        setPending(false)
      })
  }
  return (
    <details className="space-y-2">
      <summary className="cursor-pointer text-xs font-medium">请临时小精灵进组</summary>
      <p className={hint}>
        加入「{room.name}
        」后，可参与本群和所有分支。临时员工有单独的私聊工牌。只想另开一次讨论，可用下方独立话题。
      </p>
      {candidates.length > 0 && (
        <Choice
          label="候选小精灵"
          value={person?.id ?? '-'}
          onChange={setCandidate}
          options={[
            ['-', '选择已有同事'],
            ...candidates.map((p): [string, string] => [
              p.id,
              [p.profile.alias, p.nativeName, p.department].filter(Boolean).join(' · ')
            ])
          ]}
        />
      )}
      <div className={row}>
        {candidates.length > 0 && (
          <Button
            size="xs"
            variant="secondary"
            disabled={blocked || !person || person.paused}
            onClick={() => person && void join(person, false)}
          >
            请入本群
          </Button>
        )}
        <Button
          size="xs"
          variant="outline"
          disabled={blocked}
          onClick={() => {
            original.current = { directory: company.directory, revision: room.revision }
            setCreating(true)
          }}
        >
          新建并请入本群
        </Button>
      </div>
      {message && (
        <p role="status" className={hint}>
          {message}
        </p>
      )}
      <Problem message={error} />
      {creating && (
        <OfficeHire
          temporary
          hosts={[room.hostId]}
          initialProjectId={saved.projectId}
          initialPurpose={temporaryPurpose}
          onOpenChange={(open, made) => {
            if (!open) {
              setCreating(false)
              if (made) {
                void join(made, true)
              }
            }
          }}
        />
      )}
    </details>
  )
}
