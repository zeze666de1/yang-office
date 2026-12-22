import portraitService from '../../../../../../resources/yang/expressions/portrait-service.png'
import portraitTeam from '../../../../../../resources/yang/expressions/portrait-team.png'
import portraitSpecialists from '../../../../../../resources/yang/expressions/portrait-specialists.png'
import portraitCrew from '../../../../../../resources/yang/expressions/portrait-crew.png'
import portraitStaff from '../../../../../../resources/yang/expressions/portrait-staff.png'
import actionService from '../../../../../../resources/yang/expressions/action-service.png'
import actionTeam from '../../../../../../resources/yang/expressions/action-team.png'
import actionSpecialists from '../../../../../../resources/yang/expressions/action-specialists.png'
import actionCrew from '../../../../../../resources/yang/expressions/action-crew.png'
import actionStaff from '../../../../../../resources/yang/expressions/action-staff.png'
import walkStaff from '../../../../../../resources/yang/expressions/walk-staff.png'
import dialogueService from '../../../../../../resources/yang/expressions/dialogue-service.png'
import dialogueCrew from '../../../../../../resources/yang/expressions/dialogue-crew.png'
import dialogueStaff from '../../../../../../resources/yang/expressions/dialogue-staff.png'
import { departmentLooks, outfitCount, staffLooks } from '../growth/wardrobe'
import type { CrewKind, CrewRect } from '../rooms/crew'

export const expressionKeys = [
  ...departmentLooks,
  ...staffLooks,
  'boss',
  'fairy',
  'maintenance'
] as const

export type ExpressionKey = (typeof expressionKeys)[number]
export type PortraitMood = 'work' | 'happy' | 'puzzled' | 'listen' | 'speak'
export type ExpressionArt = {
  url: string
  width: number
  height: number
  rect: CrewRect
}

export const actionUrls = [actionService, actionTeam, actionSpecialists, actionCrew, actionStaff]

export function expressionKey(avatar: number | undefined, crew?: CrewKind): ExpressionKey {
  if (crew) {
    return crew
  }
  return avatar != null && Number.isInteger(avatar) && avatar >= 0 && avatar < outfitCount
    ? expressionKeys[avatar]
    : 'gm'
}

type Strip = [ExpressionArt, ExpressionArt, ExpressionArt]

function strip(url: string, a: CrewRect, b: CrewRect, c: CrewRect): Strip {
  const frame = (rect: CrewRect) => ({ url, width: 1254, height: 1254, rect })
  return [frame(a), frame(b), frame(c)]
}

// Each row shares a scale. Shoes and waistlines end two pixels above the lower edge.
const staffSteps = [
  strip(walkStaff, [46, 6, 390, 390], [438, 8, 390, 390], [828, 5, 390, 390]),
  strip(walkStaff, [36, 406, 408, 408], [423, 410, 408, 408], [818, 407, 408, 408]),
  strip(walkStaff, [47, 825, 408, 408], [440, 825, 408, 408], [829, 819, 408, 408])
]

export function staffWalkArt(avatar: number, frame: number): ExpressionArt | undefined {
  return staffSteps[avatar - departmentLooks.length]?.[frame]
}

const portraits: Record<ExpressionKey, Strip> = {
  ops: strip(portraitService, [21, 4, 404, 404], [428, 4, 404, 404], [837, 4, 404, 404]),
  design: strip(portraitService, [13, 418, 420, 420], [415, 418, 420, 420], [834, 418, 420, 420]),
  qa: strip(portraitService, [0, 842, 404, 404], [422, 842, 404, 404], [831, 842, 404, 404]),
  production: strip(portraitTeam, [15, 1, 406, 406], [422, 2, 406, 406], [839, 2, 406, 406]),
  gm: strip(portraitTeam, [17, 414, 410, 410], [433, 413, 410, 410], [844, 413, 410, 410]),
  hr: strip(portraitTeam, [3, 832, 414, 414], [417, 831, 414, 414], [835, 832, 414, 414]),
  km: strip(portraitSpecialists, [7, 2, 390, 390], [423, 6, 390, 390], [851, 2, 390, 390]),
  eng: strip(portraitSpecialists, [0, 410, 400, 400], [422, 410, 400, 400], [843, 410, 400, 400]),
  fin: strip(portraitSpecialists, [14, 837, 406, 406], [426, 837, 406, 406], [834, 837, 406, 406]),
  staffFolder: strip(portraitStaff, [75, 43, 356, 356], [446, 43, 356, 356], [844, 43, 356, 356]),
  staffPen: strip(portraitStaff, [58, 427, 368, 368], [446, 427, 368, 368], [879, 427, 368, 368]),
  staffPlans: strip(portraitStaff, [71, 826, 362, 362], [464, 826, 362, 362], [868, 826, 362, 362]),
  boss: strip(portraitCrew, [31, 10, 384, 384], [429, 8, 384, 384], [846, 10, 384, 384]),
  fairy: strip(portraitCrew, [24, 402, 374, 374], [437, 399, 374, 374], [856, 405, 374, 374]),
  maintenance: strip(portraitCrew, [20, 826, 400, 400], [421, 826, 400, 400], [842, 826, 400, 400])
}

const actions: Record<ExpressionKey, Strip> = {
  ops: strip(actionService, [26, 3, 406, 406], [395, 2, 406, 406], [807, 3, 406, 406]),
  design: strip(actionService, [19, 411, 416, 416], [411, 411, 416, 416], [808, 411, 416, 416]),
  qa: strip(actionService, [23, 829, 420, 420], [413, 829, 420, 420], [811, 829, 420, 420]),
  production: strip(actionTeam, [31, 0, 396, 396], [417, 0, 396, 396], [822, 0, 396, 396]),
  gm: strip(actionTeam, [22, 407, 412, 412], [403, 407, 412, 412], [809, 407, 412, 412]),
  hr: strip(actionTeam, [17, 827, 418, 418], [406, 827, 418, 418], [803, 827, 418, 418]),
  km: strip(actionSpecialists, [53, 2, 402, 402], [429, 2, 402, 402], [819, 2, 402, 402]),
  eng: strip(actionSpecialists, [26, 405, 412, 412], [412, 405, 412, 412], [821, 405, 412, 412]),
  fin: strip(actionSpecialists, [23, 825, 424, 424], [403, 825, 424, 424], [807, 824, 424, 424]),
  staffFolder: strip(actionStaff, [47, 5, 394, 394], [429, 6, 394, 394], [836, 5, 394, 394]),
  staffPen: strip(actionStaff, [39, 409, 408, 408], [424, 409, 408, 408], [837, 409, 408, 408]),
  staffPlans: strip(actionStaff, [50, 824, 410, 410], [430, 824, 410, 410], [843, 824, 410, 410]),
  boss: strip(actionCrew, [69, 24, 380, 380], [442, 25, 380, 380], [812, 25, 380, 380]),
  fairy: strip(actionCrew, [100, 413, 320, 320], [466, 410, 320, 320], [843, 408, 320, 320]),
  maintenance: strip(actionCrew, [62, 798, 404, 404], [427, 798, 404, 404], [809, 798, 404, 404])
}

function pair(url: string, col: number, row: number): [ExpressionArt, ExpressionArt] {
  const cell = 368
  const frame = (x: number): ExpressionArt => ({
    url,
    width: cell * 4,
    height: cell * 3,
    rect: [x * cell, row * cell, cell, cell]
  })
  return [frame(col), frame(col + 1)]
}

function staffLine(listen: CrewRect, speak: CrewRect): [ExpressionArt, ExpressionArt] {
  const frame = (rect: CrewRect) => ({ url: dialogueStaff, width: 1024, height: 1536, rect })
  return [frame(listen), frame(speak)]
}

const dialogue: Record<ExpressionKey, [ExpressionArt, ExpressionArt]> = {
  ops: pair(dialogueService, 0, 0),
  design: pair(dialogueService, 0, 1),
  qa: pair(dialogueService, 0, 2),
  production: pair(dialogueService, 2, 0),
  gm: pair(dialogueService, 2, 1),
  hr: pair(dialogueService, 2, 2),
  km: pair(dialogueCrew, 0, 0),
  eng: pair(dialogueCrew, 0, 1),
  fin: pair(dialogueCrew, 0, 2),
  staffFolder: staffLine([35, 30, 466, 466], [498, 30, 466, 466]),
  staffPen: staffLine([34, 506, 478, 478], [490, 506, 478, 478]),
  staffPlans: staffLine([43, 999, 492, 492], [499, 999, 492, 492]),
  boss: pair(dialogueCrew, 2, 0),
  fairy: pair(dialogueCrew, 2, 1),
  maintenance: pair(dialogueCrew, 2, 2)
}

export function portraitArt(key: ExpressionKey, mood: PortraitMood = 'work'): ExpressionArt {
  if (mood === 'listen' || mood === 'speak') {
    return dialogue[key][mood === 'listen' ? 0 : 1]
  }
  return portraits[key][mood === 'happy' ? 1 : mood === 'puzzled' ? 2 : 0]
}

export function actionArt(key: ExpressionKey, frame = 1): ExpressionArt {
  return actions[key][frame === 0 || frame === 2 ? frame : 1]
}
