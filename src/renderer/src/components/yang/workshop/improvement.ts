import { englishTextHash } from '../../../../../shared/text/english-text-hash'
import { isManager } from '../../../../../shared/yang-company/dispatch'
import type { Company } from '../company/roster'
import type { SessionRow, WorkshopItem, WorkRecord } from './history'
import { usableTool } from './facility'

export type WorkshopRequest = {
  itemId: string
  station: WorkshopItem['station']
  personId: string
  room?: string
  sessionId?: string
  operationId?: string
  proposed: boolean
}

export type Suggestion = {
  title: string
  tagTitle?: string
  reason: string
  action: string
  record?: SessionRow | WorkRecord
  excerpt?: string
}
export function toolRecords(item: WorkshopItem, personId: string) {
  return (item.history ?? [])
    .filter(
      (r) => r.turn.botId === personId && r.turn.operationId !== item.report?.turn.operationId
    )
    .sort((a, b) => b.post.createdAt - a.post.createdAt)
}

export function failedUse(latest?: WorkRecord) {
  return (
    !!latest &&
    !!(
      latest.turn.error ||
      latest.turn.outcome === 'failure' ||
      (!latest.trial && latest.calls.some((call) => call.status === '失败'))
    )
  )
}

export function improvement(item: WorkshopItem, personId?: string): Suggestion | undefined {
  if (!personId || item.retired) {
    return
  }
  const records = toolRecords(item, personId)
  const latest = records[0]
  const failure = failedUse(latest)
  const used = records.find(
    (r) =>
      !r.turn.error &&
      (!r.turn.outcome || r.turn.outcome === 'success') &&
      (r.files.some((f) => f.adopted != null) ||
        (!r.trial && r.calls.some((call) => call.status === '完成')))
  )
  const sample = records.find(
    (r) => r.trial && r.answer && !r.turn.error && (!r.turn.outcome || r.turn.outcome === 'success')
  )
  if (item.needsOwner) {
    return {
      title: '给接线台加一盏授权灯',
      reason: item.detail,
      action:
        '接回原授权入口。缺权限时显示谁来处理，验证通过才恢复试用。不要索取、转发或代填密钥。',
      record: undefined
    }
  }
  if (item.unavailable) {
    if (item.report || (!latest && !/失败|配置无效|启动出错|修复/.test(item.detail))) {
      return
    }
    return {
      title: '让失效的工具自己收起',
      reason: item.detail,
      action:
        '保留旧作品和来源，撤下失效动作并标明缺什么。检查原工具开关和适用范围，修好后用副本复验。',
      record: latest
    }
  }
  if (failure) {
    return {
      title: '给这一步补个出错提示',
      reason: latest.trial ? '最近一轮试用遇到了问题' : '最近一轮有失败记录',
      action: '先查原回合的失败原因和已有修法。把能修正的条件放在动作前提示，条件没变就别重跑。',
      record: latest
    }
  }
  const note = item.proposal
  if (note && note.record.turn.botId === personId && !note.record.turn.revoked) {
    return {
      title: note.appearance ? '同事想改改工具的样子' : '同事想给工位添个动作',
      reason: '原群里的提议，效果待试',
      action: note.appearance
        ? '请使用部门确认图样和点按反馈。优先换一张留版图，沿用原动作。'
        : '请经办人带一份副本演示提议，先试原工具能否直接组合。确认省事再接到工位。',
      record:
        records.find((r) => r.turn.operationId === note.record.turn.operationId) ?? note.record,
      excerpt: note.excerpt
    }
  }
  if (used) {
    const adopted = used.files.some((f) => f.adopted != null)
    return {
      title: adopted ? '把工具和同轮样件摆在一起' : '把这一步放到工位上',
      reason: adopted ? '这轮有成品被采用' : '有该服务的完成记录',
      action: adopted
        ? '让工位能在工具和这轮成品之间切换，标出版本与经办人。核实实际用法后再让伙伴借用。'
        : '给这个工具留一个可再用的工位入口，能看到调用结果和限制。别的项目只带方法，不带原件。',
      record: used
    }
  }
  if (sample) {
    return {
      title: '先对照这轮样件',
      // Existing applications use this title in their receipt tag.
      tagTitle: '给试用台加个样件对照',
      reason: '已有试用回帖，效果待核',
      action:
        '先到「试过以后」展开「对照样件」，核对原始输入、员工回帖和留版。现成办法够用就沿用，仍有重复操作再提工位改动。',
      record: sample
    }
  }
  return undefined
}

function clean(value: string, limit = 76) {
  return value
    .replace(/[\s@＠「」【】]+/gu, ' ')
    .trim()
    .slice(0, limit)
}

function head(company: Company, id: string, title: string) {
  const directors = company.people.filter(
    (p) =>
      p.seated &&
      p.profile.departmentId === id &&
      p.profile.position === 'director' &&
      p.profile.employment === 'regular' &&
      company.bots.some((b) => b.id === p.id && !b.paused)
  )
  return directors.length === 1 ? `${title}「${clean(directors[0].name)}」` : title
}

export function improvementTag(item: WorkshopItem, personId: string, plan: Suggestion) {
  const source = plan.record?.turn.operationId
  const title = plan.tagTitle ?? plan.title
  return `【工位改进 ${englishTextHash(JSON.stringify([item.id, personId, title, source]))}】`
}

export function maintenanceEntry(
  company: Company,
  item: WorkshopItem,
  personId: string,
  groupId: string | undefined,
  plan: Suggestion
) {
  const user = company.people.find((p) => p.id === personId)
  const tag = improvementTag(item, personId, plan)
  const department = clean(user?.department || '使用部门')
  const desk = user?.profile.departmentId
  const design = head(company, 'design', '设计')
  const works = head(company, 'works', '工务')
  const origin = desk ? head(company, desk, department) : department
  const source = plan.record ? `来源群第 ${plan.record.post.sequence} 条` : '当前工具设置'
  const record = plan.record
  const turn = record?.turn
  const sameOwner =
    !!turn && turn.botId === personId && !turn.revoked && !turn.error && turn.outcome === 'success'
  const tool: WorkshopRequest | undefined =
    usableTool(item, personId) &&
    (!record || sameOwner) &&
    !(record && 'calls' in record && failedUse(record))
      ? {
          itemId: item.id,
          station: item.station,
          personId,
          room: record?.room ?? groupId,
          sessionId: turn?.sessionId,
          operationId: turn?.operationId,
          proposed: !!turn && item.proposal?.record.turn.operationId === turn.operationId
        }
      : undefined
  const description = [
    `${tag} ${plan.title}。依据为${source}，${clean(plan.reason)}。`,
    `请总经理先看现成做法，确认是否批准接入。${plan.action}`,
    `若需改造且获批，请${design}出工位小图和点按反馈，留版交回原群。`,
    `请${works}按原工具接好动作，验证停用回退和换图不重跑。用原接线就能解决时不另做。`,
    `请${origin}组织经办人用自己的副本复验，带样件、差异与限制回原话题。仅共享可复用的方法。`
  ].join('\n')
  return {
    tab: 'maintenance' as const,
    tool,
    personId,
    groupId: plan.record?.room ?? groupId,
    subject: `${department} · ${item.kind}「${clean(item.title)}」`.slice(0, 120),
    suggestion: plan.record && plan.excerpt ? clean(plan.excerpt, 181) : undefined,
    description
  }
}

export function managerReceipt(company: Company, rows: SessionRow[], tag: string) {
  return rows.find(
    ({ post, turn }) =>
      post.author.kind === 'owner' &&
      !post.automationRun &&
      post.text.includes('工务报修') &&
      post.text.includes(tag) &&
      !turn.revoked &&
      company.bots.some((b) => b.id === turn.botId && isManager(company.directory, b))
  )
}

export function teachingReference(record?: WorkRecord) {
  if (!record) {
    return ''
  }
  const compare = record.files.some((f) => f.adopted != null)
    ? '上轮有成品被采用，请独立核对工具在其中做了什么。'
    : '上次的记录只能作参考。先比现有做法，不预设有效。'
  return `${compare}用本项目的材料，先和经办人核对适用边界。说明和现有办法相比省了哪一步、谁能复用。请知识岗把核实过的通用方法交回原知识库，不带原项目正文。`
}
