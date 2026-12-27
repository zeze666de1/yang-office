import { useState, type ReactNode } from 'react'
import { CircleGauge, Sparkles, Volume2, VolumeX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { GameArt } from '../../illustration'
import { LeisureControl } from '../../engines/Leisure'
import { MotorArt } from '../../motor'
import { changeLife, useLifePreferences } from '../../life/preferences'
import { setBuilding, useBuilding } from '../preferences'

type Props = { onTeam: () => void; children?: ReactNode }

export function BuildingControls({ onTeam, children }: Props) {
  const { quick, name, motorDisplay } = useBuilding()
  const { quiet } = useLifePreferences()
  const [renaming, changeName] = useState(false)
  const [draft, write] = useState(name)
  return (
    <div className="yt-settings scrollbar-sleek">
      {children}
      <LeisureControl compact />
      <Button variant="ghost" size="sm" onClick={onTeam}>
        <GameArt name="plus" size={20} />
        加部门和工位
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => changeLife((x) => ({ ...x, quiet: !quiet }))}
      >
        {quiet ? <VolumeX /> : <Volume2 />}
        {quiet ? '叫大家出来聊聊' : '让闲聊安静点'}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setBuilding({ quick: !quick })}>
        <CircleGauge />
        {quick ? '恢复转场动画' : '跳过转场动画'}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => setBuilding({ motorDisplay: !motorDisplay })}
      >
        <MotorArt part="helmet" width={20} />
        {motorDisplay ? '收起车盔陈列' : '展示车盔陈列'}
      </Button>
      {renaming ? (
        <form
          className="flex min-w-0 gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            if (draft.trim()) {
              setBuilding({ name: draft.trim() })
              changeName(false)
            }
          }}
        >
          <Input
            aria-label="楼牌名称"
            value={draft}
            maxLength={32}
            onChange={(e) => write(e.target.value)}
          />
          <Button size="sm" type="submit" disabled={!draft.trim()}>
            挂上
          </Button>
          <Button size="sm" type="button" variant="ghost" onClick={() => changeName(false)}>
            取消
          </Button>
        </form>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            write(name)
            changeName(true)
          }}
        >
          <Sparkles />
          换个楼名
        </Button>
      )}
    </div>
  )
}
