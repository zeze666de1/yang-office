import type { Company } from '../company/roster'
import { staffLabel } from './identity'
import { workTag, type WorkOrder } from './model'
import { buildLabel, screenLabel } from './runtime'

export const seatPriority = '先借闲置座位，没有才增一套'

export function requiresEngineer(order: WorkOrder) {
  return order.intent !== 'make' || order.target.kind === 'tool' || order.target.kind === 'software'
}

export function originalVersion(target: WorkOrder['target']) {
  if (!target.version || target.kind === 'delivery') {
    return undefined
  }
  if (target.roomId && /^\d+$/.test(target.version)) {
    return `房间布置第 ${target.version} 版`
  }
  return target.version.length <= 24 ? `原件版本 ${target.version}` : undefined
}

export function workScope(order: WorkOrder) {
  if (order.target.kind === 'software') {
    return order.scope === 'whole' ? '整件报修' : '局部报修'
  }
  return order.scope === 'whole' ? '重做这一件' : '只改这里'
}

export function workBrief(order: WorkOrder, company: Company, roomTitle?: string) {
  const { target, source, history } = order
  const name = (id?: string) => staffLabel(company, id)
  const who = name(target.botId)
  const change = history.at(-1)
  const wiring = target.kind === 'tool' && !!target.station
  const softwareRepair = target.kind === 'software' && order.intent === 'repair'
  const separate = wiring || target.kind === 'software'
  const assignment = requiresEngineer(order)
    ? [
        wiring
          ? '请总经理独立判断本版是否允许现场人员实际接线。确实批准时，先简明说明批准工具接线，再在本话题交接工务。仅演练、仍有条件或不批准时，请说清限制。涉及底层改变请说明影响和还原办法，交老板决定。'
          : softwareRepair
            ? '请总经理在原群明确是否批准本版申请、办理范围和分工。有前置条件请先确认再批准。涉及底层改动请说明影响和还原办法，交老板决定。'
            : '请总经理先明确决定，例如批准施工、暂不批准或再确认。有前置条件请先确认再批准。分工走原群交接。只有底层改变才请老板决定，并写明影响和还原办法。',
        order.intent === 'expand'
          ? [
              `工单修订第 ${order.revision} 版。房间布置版本另列，请分别核对。`,
              order.seatReuse
                ? '本单指定按共用摆法另设一套，不搬原桌、不占现有空席。请总经理决定，批准后在原话题交接设计、生产、工务。'
                : `${seatPriority}。请总经理批准后在原话题交接，由设计、生产、工务办理。`,
              '请设计核对现有桌椅，确认后回复“选用现有桌椅”。生产核对适配后在原群项目目录写入下面这份 .json 文件，用 Markdown 本机绝对路径链接交件，勿仅粘贴文字。',
              JSON.stringify(deskKit(order)),
              '工务接手后回复“工务已接手工位安装”。现场会核对原同事座位、通道和本人试用。',
              '审批和接手已说清，工务间仍显示待核时，请在原单说明卡在哪一步。有新情况再核对，无需反复点名重述。'
            ].join('\n')
          : wiring
            ? '请工务在本话题核对本人、原工具和现有快捷项，明确说明是否接手工具接线。接手与现场操作分开记录。沿用原图与已有动作，换图不重跑。使用部门回原入口另试副本。'
            : softwareRepair
              ? '请工务按本版说明和批复办理。若只需复查或另有人负责修订，用获准的材料核对原入口，不改源码。已有修复先核实，勿重复改动。需修复且已获准时，在工作副本复现并修复。'
              : order.intent === 'repair'
                ? '请工程同事复现原问题，交回可核对的修复、版本和原路径复试结果。尚未安装就注明。'
                : '请工程同事核实变化、影响和恢复办法，普通改动由总经理安排。'
      ]
    : [
        target.kind === 'delivery'
          ? '请原经办人改稿，留住旧版，给出原话题能打开的新稿。'
          : '请设计出样、生产交带来源的可用 .yang.json 图样包，附原话题能打开的文件链接。仅改指定部件，不动其他同款。',
        '需要改布局、逻辑或接线时先提请总经理批准，不要直接动工。'
      ]
  return [
    `${workTag(order)} ${workScope(order)} · ${target.label}`,
    [who, roomTitle, target.part, originalVersion(target)].filter(Boolean).join(' · '),
    target.instanceId && `指定物件 ${target.instanceId}`,
    target.kind === 'software' &&
      ['报修环境', buildLabel(order.reportedBuild), screenLabel(order.reportedScreen)]
        .filter(Boolean)
        .join(' · '),
    source && `来自${name(source.botId) ?? '同事'}的提议，由我转交。`,
    separate && change && '旧版背景 · 保留原始诉求与样件依据，旧批复不沿用。',
    ...history.map((revision) => `第 ${revision.revision} 版 · ${revision.description}`),
    separate &&
      change &&
      `本版申请 · 第 ${order.revision} 版。以本版明确变更的范围为准，未更改的限制保留。有冲突请先核实。`,
    (change && !separate ? '这次补充：' : '') + order.description,
    order.attachments.length > 0 && `参考件 · ${order.attachments.map((a) => a.label).join('、')}`,
    ...assignment,
    target.kind === 'software' &&
      [
        '请在原话题交回核查依据，已有原件直接引用。未安装或未复试请注明，勿代报通过。质审按本单要求复核。',
        '仅核查不填修复阶段。实际修复交件才用以下格式。请用项目目录中 JSON 原件的 Markdown 绝对路径链接，勿贴私聊或凭据。',
        JSON.stringify({
          orderId: order.id,
          revision: order.revision,
          affectedVersion: order.reportedBuild?.version ?? '待核实'
        }),
        '同时填写 reproduction（复现过程）、change（修复依据）、rollback（恢复办法）、test（原路径复试步骤）。有复测才填 result。',
        'stage 用 source 表示仅改了源码，candidate 表示候选包，release 表示已发布正式包。只在有交付包时填写真实 version，每次更新另留一版。'
      ].join('\n')
  ]
    .filter(Boolean)
    .join('\n')
}

export function deskKit(order: WorkOrder) {
  return {
    orderId: order.id,
    revision: order.revision,
    roomId: order.target.roomId,
    personId: order.target.botId,
    desk: 'desk',
    chair: 'chair'
  }
}
