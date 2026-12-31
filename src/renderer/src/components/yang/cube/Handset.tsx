import { useEffect, useRef } from 'react'
import { useKeepFloatingTerminalTriggerClear } from '@/components/floating-terminal/trigger/floating-terminal-trigger-keep-clear'
import { GameArt } from '../illustration'
import { canUseKeys } from './navigation'

export function Handset({ count, onOpen }: { count: number; onOpen: () => void }) {
  const handset = useRef<HTMLButtonElement>(null)
  useKeepFloatingTerminalTriggerClear(handset, true, { observeStyle: true })
  useEffect(() => {
    const wake = (event: KeyboardEvent) => {
      if (
        !event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.code !== 'KeyM' ||
        !canUseKeys(event) ||
        document.querySelector('[role=dialog][data-state=open]')
      ) {
        return
      }
      event.preventDefault()
      onOpen()
    }
    window.addEventListener('keydown', wake)
    return () => window.removeEventListener('keydown', wake)
  }, [onOpen])
  const lit = count > 0
  return (
    <button
      ref={handset}
      type="button"
      className="yo-handset ga-press !gap-0 !border-0 !bg-transparent !p-0 !shadow-none"
      aria-label="拿出手机"
      aria-keyshortcuts="Alt+M"
      data-cube={lit ? 'mail' : 'idle'}
      title={`命令方块 · Alt+M${lit ? ` · ${count} 条新动静` : ''}`}
      onClick={onOpen}
    >
      <GameArt
        name={lit ? 'cubeMail' : 'cube'}
        size="clamp(56px, 9vh, 88px)"
        className="!block drop-shadow-md"
      />
      {lit && (
        <b className="yo-number" aria-live="polite">
          {count > 99 ? '99+' : count}
        </b>
      )}
      <strong className="rounded-md border border-(--yang-gold) bg-(--yang-ink) px-2 py-1 text-xs text-(--yang-parchment)">
        {lit ? '有来信' : '命令方块'}
      </strong>
    </button>
  )
}
export default Handset
