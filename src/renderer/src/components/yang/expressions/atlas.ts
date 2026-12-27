import reverse from '../../../../../../resources/yang/expressions/reverse.png'
import lap from '../../../../../../resources/yang/expressions/lap.png'
import reach from '../../../../../../resources/yang/expressions/reach.png'
import calm from '../../../../../../resources/yang/expressions/calm.png'
import stride from '../../../../../../resources/yang/expressions/stride.png'
import offer from '../../../../../../resources/yang/expressions/offer.png'
import caps from '../../../../../../resources/yang/expressions/caps.png'
import portraits from '../../../../../../resources/yang/expressions/portraits.png'
import motion from '../../../../../../resources/yang/expressions/motion.png'
import serviceWear from '../../../../../../resources/yang/expressions/serviceWear.png'
import ledgerWear from '../../../../../../resources/yang/expressions/ledgerWear.png'
import crewWear from '../../../../../../resources/yang/expressions/crewWear.png'
import props from '../../../../../../resources/yang/expressions/props.png'
import features from '../../../../../../resources/yang/expressions/features.png'
import pinSheet from '../../../../../../resources/yang/expressions/pins.png'

export const urls = {
  reverse,
  lap,
  reach,
  calm,
  props,
  features,
  pins: pinSheet,
  stride,
  offer,
  caps,
  portraits,
  motion,
  serviceWear,
  ledgerWear,
  crewWear
}

// Neck anchors in original sheet pixels. Columns: rest, stride, seated work, signature task.
export const bodyAnchors = [
  ['serviceWear', 0, 156, 457, 760, 1050],
  ['motion', 0, 171, 490, 775, 1068],
  ['serviceWear', 1, 162, 467, 744, 1082],
  ['serviceWear', 2, 157, 461, 759, 1082],
  ['motion', 1, 160, 478, 773, 1082],
  ['serviceWear', 3, 161, 463, 755, 1058],
  ['ledgerWear', 0, 164, 472, 770, 1064],
  ['ledgerWear', 1, 166, 474, 771, 1072],
  ['ledgerWear', 2, 162, 477, 766, 1071],
  ['ledgerWear', 3, 170, 475, 762, 1064],
  ['crewWear', 0, 159, 460, 756, 1077],
  ['crewWear', 1, 162, 465, 748, 1057],
  ['motion', 2, 160, 482, 762, 1098],
  ['motion', 3, 170, 489, 776, 1070],
  ['crewWear', 2, 156, 459, 747, 1047],
  ['crewWear', 3, 150, 457, 731, 1053]
] as const

export const faces = [2, 0, 2, 3, 1, 0, 2, 1, 3, 2, 1, 0, 3, 1]
export const irises = [4, 6, 4, 7, 5, 6, 4, 7, 5, 6, 7, 4, 7, 5]
export const pins = ['star', 'leaf', 'moon', 'crown']
export const tools = [
  'bell',
  'design',
  'audit',
  'gear',
  'book',
  'people',
  'book',
  'chip',
  'cost',
  'paper',
  'pen',
  'paper',
  'tool',
  'paper',
  'mail',
  'chip'
]
export const holds = [
  'mail',
  'paper',
  'pen',
  'book',
  'tool',
  'design',
  'bell',
  'audit',
  'gear',
  'cost',
  'people',
  'chip'
]
export const exchange = [4, 0, 5, 6, 1, 7, 8, 9, 10, 11, 12, 13, 2, 3, 14, 15]
export const passingNeck = [
  177, 486, 797, 1105, 174, 485, 791, 1105, 174, 489, 792, 1106, 175, 487, 794, 1113
]
export const presentingNeck = [
  150, 440, 756, 1065, 140, 439, 755, 1060, 137, 446, 750, 1066, 138, 446, 749, 1065
]

export const lapNeck = [
  149, 443, 754, 1053, 134, 438, 749, 1056, 133, 437, 747, 1055, 131, 436, 748, 1055
]
// Elbow and palm centres in lap.png. Only the forearm moves, never the seated
// legs, the hand on the knee, or the shoulder supporting the visitor's head.
export const lapArm = [
  [210, 123, 266, 102],
  [510, 122, 567, 104],
  [824, 127, 881, 109],
  [1123, 123, 1184, 102],
  [202, 422, 258, 406],
  [501, 423, 563, 405],
  [819, 430, 879, 411],
  [1124, 424, 1184, 407],
  [204, 728, 261, 711],
  [512, 725, 569, 711],
  [821, 730, 878, 713],
  [1124, 729, 1185, 709],
  [198, 1041, 258, 1020],
  [504, 1045, 566, 1022],
  [812, 1041, 873, 1022],
  [1124, 1043, 1184, 1024]
]
export const calmNeck = [
  154, 446, 771, 1091, 159, 459, 775, 1090, 156, 465, 775, 1097, 155, 462, 768, 1097
]
export const reachNeck = [
  172, 484, 790, 1096, 167, 482, 791, 1101, 165, 483, 790, 1100, 170, 485, 788, 1100
]
