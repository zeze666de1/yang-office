import { Choice } from '../company/elements'
import type { Company } from '../company/roster'
import { GameArt } from '../illustration'
import { workerLabel } from '../workshop/trial-rooms'
import { Current } from './Current'
import { Groups } from './Groups'
import { Letters } from './Letters'
import './history.css'

export type HistoryPanelProps = {
  company: Company
  personId?: string
  onPerson: (id: string) => void
  onChat: (id: string) => void
  onProject: (id: string) => void
}

export default function HistoryPanel({
  company,
  personId,
  onPerson,
  onChat,
  onProject
}: HistoryPanelProps) {
  const people = company.people.filter((p) => company.bots.some((bot) => bot.id === p.id))
  const person = people.find((p) => p.id === personId)
  const bot = company.bots.find((b) => b.id === person?.id)
  const read = 'yangHistory' in window.api ? window.api.yangHistory : undefined
  return (
    <div className="yh-archive scrollbar-sleek" data-testid="yang-history">
      <header className="ga-bar">
        <GameArt name="cubeOpen" size={62} />
        <div className="min-w-0 flex-1">
          <h2>{bot ? `${bot.name}的旧日来信` : '旧日来信'}</h2>
          <p>旧信只在本机读。回到会话时，不会带上这里的文字。</p>
        </div>
        {people.length > 0 && (
          <Choice
            label="翻谁的旧信"
            value={person?.id ?? ''}
            onChange={onPerson}
            options={people.map((p) => [p.id, workerLabel(p)])}
          />
        )}
      </header>
      {bot && company.state === 'ready' ? (
        <div className="yh-desk" key={bot.id}>
          {read ? (
            <Letters botId={bot.id} name={bot.name} read={read} />
          ) : (
            <p className="ga-scroll p-4">当前版本还没有旧档入口。</p>
          )}
          <aside className="yh-aside scrollbar-sleek">
            <Current bot={bot} onChat={onChat} />
            <Groups company={company} botId={bot.id} onProject={onProject} />
          </aside>
        </div>
      ) : (
        <div
          className="ga-scroll mx-auto flex max-w-xl items-center gap-3 p-6 text-sm"
          role="status"
        >
          <GameArt name="book" size={40} />
          {company.state !== 'ready'
            ? '员工名册暂未核实，请稍后再看。'
            : people.length
              ? '先从上方选一位同事。每次只翻你们两个人之间的旧信。'
              : '名册里还没有可以查看旧信的同事。'}
        </div>
      )}
    </div>
  )
}
