import { useState } from 'react'
import {
  commitSpace,
  previewSpace,
  redoSpace,
  spaceHistory,
  undoSpace,
  useSpace,
  type Space,
  type SpaceEdit
} from '../space'

type Steps = { base: Space; list: SpaceEdit[]; cursor: number; view: Space }
const start = (base: Space): Steps => ({ base, list: [], cursor: 0, view: base })

// Read the history that belongs to this subscribed snapshot, including after a cross-window edit.
const historyFor = (space: Space) => ({ ...spaceHistory(), revision: space.revision })

export function useArrangement() {
  const live = useSpace()
  const [steps, store] = useState(() => start(live))
  const [error, report] = useState('')
  const [status, say] = useState('')
  const { base, list, cursor } = steps
  const dirty = cursor > 0
  const stale = base !== live && !!list.length
  const view = dirty ? steps.view : live
  const history = historyFor(live)
  function done(next: Space, message: string) {
    store(start(next))
    report('')
    say(message)
  }
  function stage(edit: SpaceEdit) {
    const result = previewSpace(edit, view)
    if (!result.ok) {
      report(result.error)
      return false
    }
    store({
      base: dirty ? base : live,
      list: [...list.slice(0, cursor), edit],
      cursor: cursor + 1,
      view: result.space
    })
    report('')
    say('预摆中，尚未保存')
    return true
  }
  function step(delta: 1 | -1) {
    const seek = cursor + delta
    if (seek < 0 || seek > list.length || stale) {
      return
    }
    const next = seek ? previewSpace(list.slice(0, seek), base) : { ok: true as const, space: base }
    if (!next.ok) {
      report(next.error)
      return
    }
    store({ ...steps, cursor: seek, view: next.space })
    report('')
    say(delta === 1 ? '已重做一步' : '已撤销一步')
  }
  function restore(delta: 1 | -1) {
    if (dirty || stale) {
      return
    }
    const result = delta === 1 ? redoSpace() : undoSpace()
    if (result.ok) {
      done(result.space, delta === 1 ? '已恢复上次布置' : '已撤回上次布置')
    } else {
      report(result.error)
    }
  }
  function save() {
    if (!dirty || stale) {
      return
    }
    const result = commitSpace(list.slice(0, cursor), base)
    if (result.ok) {
      done(result.space, '布置已保存，可以回房间看看了！')
    } else {
      report(result.error)
    }
  }
  return {
    view,
    live,
    dirty,
    stale,
    history,
    cursor,
    canRedo: cursor < list.length,
    error: error || history.problem,
    status,
    stage,
    report,
    step,
    restore,
    save,
    discard: () => done(live, '已回到最新布置')
  }
}
