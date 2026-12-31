import { canBanter } from '../life/stories'
import { statusNames } from '../scene/floor'
import { stateOf } from '../scene/layout'
import type { PlayPerson } from './types'

// A completed turn is not a receipt. Only the room's actual handoff can name a delivery.
export function staffCaption(person: PlayPerson) {
  const key = person.status?.trim()
  const status =
    key && Object.hasOwn(statusNames, key)
      ? statusNames[key]
      : key && /\p{Script=Han}/u.test(key)
        ? key
        : key
          ? statusNames.unverifiable
          : undefined
  const action = person.activity?.trim()
  const activity = action && action !== key ? action : undefined
  const work = person.bubble?.trim()
  const filed = person.handoff?.kind === 'delivery' && work?.startsWith('交件')
  const delivery = filed ? work?.replace(/^交件\s*·?\s*/u, '') : undefined
  const request = !filed && !!(person.handoff?.kind === 'request' || work || key === 'permission')
  function brief() {
    if (request) {
      if (key === 'permission' || work === '待授权') {
        return statusNames.permission
      }
      if (work?.includes('确认')) {
        return '待确认'
      }
      return work?.match(/^\d+\s*件待答$/u) ? work.replace(/\s/g, '') : '等你答'
    }
    if (delivery && !person.visitor && stateOf(key) === 'busy') {
      return statusNames.working
    }
    if (person.handoff?.kind === 'delivery') {
      return delivery || '递交件'
    }
    if (canBanter(person) && person.mood) {
      return person.mood
    }
    return activity || status || statusNames.inactive
  }
  const text = brief()
  const detail = [
    ...new Set([person.department, status, activity, work || text, person.mood, person.equipment])
  ]
    .filter(Boolean)
    .join(' · ')
  return { text, detail, request, delivery }
}
