import type { FaceStyle } from './face-styles'
import type { PortraitMood } from './index'

export type Visage = FaceStyle['visage']
export type Expression = { mood?: PortraitMood; blink?: boolean; speak?: boolean }
export type Point = { x: number; y: number }

// All landmarks are in collar space, looking right. The rig mirrors the
// whole head at once. Hair, glasses and the camera do not change skull size.
const build = {
  sweet: {
    rx: 33,
    crown: -57.4,
    chin: 3,
    jaw: 12.2,
    cheek: 33.2,
    eyeY: -17.85,
    span: 20.1,
    open: 11.6,
    brow: 1.95,
    arch: 3.4,
    tilt: 0.2,
    smile: 3.4,
    gaze: 0.275,
    blush: 0.34,
    iris: '#814535',
    light: '#e8a050',
    angle: -0.145
  },
  elegant: {
    rx: 30.9,
    crown: -59.4,
    chin: 5,
    jaw: 9.3,
    cheek: 30.4,
    eyeY: -21.8,
    span: 19.8,
    open: 8.7,
    brow: 1.75,
    arch: 2.1,
    tilt: 2.1,
    smile: 1.9,
    gaze: 0.17,
    blush: 0.2,
    iris: '#623348',
    light: '#dc8185',
    angle: -0.06
  },
  sporty: {
    rx: 32.5,
    crown: -56.4,
    chin: 3.4,
    jaw: 13,
    cheek: 31.8,
    eyeY: -19.45,
    span: 19.4,
    open: 10.1,
    brow: 2.25,
    arch: 1.5,
    tilt: 1.5,
    smile: 4,
    gaze: 0.23,
    blush: 0.22,
    iris: '#284e56',
    light: '#71c59e',
    angle: -0.025
  },
  warm: {
    rx: 33,
    crown: -57.4,
    chin: 4,
    jaw: 13,
    cheek: 31,
    eyeY: -19.65,
    span: 19.7,
    open: 10.4,
    brow: 1.85,
    arch: 3.8,
    tilt: -0.6,
    smile: 3,
    gaze: 0.19,
    blush: 0.26,
    iris: '#7d4235',
    light: '#ed9f53',
    angle: -0.085
  },
  sunny: {
    rx: 33,
    crown: -57.4,
    chin: 3.5,
    jaw: 14.6,
    cheek: 32,
    eyeY: -19.65,
    span: 19.3,
    open: 10.3,
    brow: 2.35,
    arch: 2.5,
    tilt: 0.4,
    smile: 3.7,
    gaze: 0.24,
    blush: 0.14,
    iris: '#663a2c',
    light: '#d28f44',
    angle: 0.035
  },
  composed: {
    rx: 33,
    crown: -59.4,
    chin: 5,
    jaw: 14.8,
    cheek: 30.9,
    eyeY: -21.85,
    span: 19.8,
    open: 8.3,
    brow: 2.75,
    arch: 1,
    tilt: 0.8,
    smile: 1.4,
    gaze: 0.15,
    blush: 0.06,
    iris: '#4c4054',
    light: '#9589b5',
    angle: 0.09
  },
  keen: {
    rx: 33.4,
    crown: -58.4,
    chin: 5,
    jaw: 12.4,
    cheek: 31.5,
    eyeY: -19.8,
    span: 20.1,
    open: 9.6,
    brow: 2.4,
    arch: 1.8,
    tilt: 1.2,
    smile: 1.55,
    gaze: 0.24,
    blush: 0.12,
    iris: '#633727',
    light: '#de974c',
    angle: 0.205
  },
  mild: {
    rx: 34,
    crown: -57.4,
    chin: 4.3,
    jaw: 15,
    cheek: 32.1,
    eyeY: -19.95,
    span: 19.5,
    open: 9.9,
    brow: 2.25,
    arch: 2.7,
    tilt: -0.5,
    smile: 2.9,
    gaze: 0.17,
    blush: 0.16,
    iris: '#614934',
    light: '#d1a662',
    angle: 0.055
  }
} satisfies Record<Visage, object>

function isVisage(choice: string): choice is Visage {
  return Object.hasOwn(build, choice)
}

export function faceType(style: FaceStyle, choice?: string): Visage {
  return choice && isVisage(choice) ? choice : style.visage
}

function measure(type: Visage) {
  const b = build[type]
  const center = b.cheek * 0.366

  const mouth = { x: center + 2.8, y: b.eyeY + (b.chin - b.eyeY) * 0.637 }
  const ear = { x: -b.rx * 0.468, y: b.eyeY + 5.35 }
  function locate(far: boolean) {
    const scale = far ? 0.685 : 1
    const x = center + b.span * (far ? 0.51 : -0.51)
    const y = b.eyeY - (far ? 1.2 : 0)
    const radius = (b.open > 10.5 ? 7.15 : 7.2) * scale
    const lid = b.open * (far ? 0.92 : 1)
    const frame = { x, y: y - 0.38, rx: radius + (far ? 2.73 : 3.32), ry: lid * 0.5 + 3.23 }
    const brow = { x, y: frame.y - frame.ry - 3.4 }
    const pupil = { x: x + radius * b.gaze, y: y - 0.15 }
    return { x, y, far, scale, radius, lid, frame, brow, pupil }
  }
  const near = locate(false),
    far = locate(true)
  const nose = {
    x: center + 6.5,
    y: Math.max(b.eyeY + (b.chin - b.eyeY) * 0.414, far.frame.y + far.frame.ry + 3.08)
  }
  return { type, ...b, ear, nose, mouth, center, near, far }
}

export type HeadPlan = ReturnType<typeof measure>
export type EyePlan = HeadPlan['near']
const cache = new Map<Visage, HeadPlan>()
export function headPlan(type: Visage) {
  let plan = cache.get(type)
  if (!plan) {
    plan = measure(type)
    cache.set(type, plan)
  }
  return plan
}
