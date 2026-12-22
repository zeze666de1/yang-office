export type Person = {
  id: string
  name: string
  department: string
  status?: string
  bubble?: string
  followUpId?: string
}

const roles = [
  /^(ops|operations)$|经营|服务|接待|运营/i,
  /^(des|design)$|设计|品牌|空间|美术/i,
  /^(qa|audit)$|质审|质量|审计|复核/i,
  /^(prod|production|works)$|生产|工务|维修|修理/i,
  /^(gm|ceo)$|总经理|总办|管理层/i,
  /^hr$|人力|人事|招聘/i,
  /^km$|知识|档案|标准/i,
  /^(eng|dev)$|数智|工程|发现|研发|开发/i,
  /^fin$|财务|成本|会计/i
]

export function themeFor(department: string) {
  const i = roles.findIndex((re) => re.test(department))
  if (i === 0 || i === 5) {
    return 'lobby'
  }
  if (i === 3 || i === 7) {
    return 'workshop'
  }
  if ([2, 6, 8].includes(i)) {
    return 'library'
  }
  return 'studio'
}
export function stateOf(status?: string) {
  const value = status?.trim().toLowerCase() ?? ''
  if (/^(busy|running|working|in_progress|忙碌|进行中|工作中|执行中|处理中)$/.test(value)) {
    return 'busy'
  }
  if (
    /^(blocked|waiting|pending|error|failed|unconfirmed|permission|paused|待答|等待|异常|阻塞)$/.test(
      value
    )
  ) {
    return 'blocked'
  }
  if (/^(idle|ready|空闲|就绪|在线)$/.test(value)) {
    return 'idle'
  }
  return 'unknown'
}
export function identity(person: Person) {
  for (const str of [person.id, person.name, person.department]) {
    const index = roles.findIndex((re) => re.test(str))
    if (index !== -1) {
      return index
    }
  }
  return -1
}
