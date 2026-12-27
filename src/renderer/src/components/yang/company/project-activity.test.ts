import { describe, expect, it } from 'vitest'
import { projectWorkNotice } from './project-activity'

describe('projectWorkNotice', () => {
  it('keeps a failed send visibly blocked', () => {
    expect(
      projectWorkNotice({
        blocked: '原话题已有记录，未确认接手',
        ready: true,
        progress: '',
        accepted: false,
        hasItems: false
      })
    ).toEqual({ text: '已阻断 · 原话题已有记录，未确认接手', status: true })
  })

  it('does not turn a verified receipt into a fabricated work item', () => {
    expect(
      projectWorkNotice({
        ready: true,
        progress: '',
        accepted: true,
        hasItems: false
      })
    ).toEqual({
      text: '已收到原群接单回执，尚未读到原生事项节点，请回原群核对执行状态。',
      status: true
    })
  })

  it('keeps an ordinary empty project neutral', () => {
    expect(
      projectWorkNotice({
        ready: true,
        progress: '',
        accepted: false,
        hasItems: false
      })
    ).toEqual({ text: '暂无单独登记的事项。群聊记录见下方「交接与回复」。', status: false })
  })
})
