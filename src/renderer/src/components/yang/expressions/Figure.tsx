import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useOfficeAssets } from '../assets'
import { prepareParts } from './materials'
import { expressionSeed, frameKey, phase, speakingAt, type Figure, type Pose } from './rig'
import { drawSampledFigure } from '../play/figure'
import { actionArt, expressionKey } from './index'
import { sheetStyle } from '../play/performance'

export type FigureProps = {
  figure: Figure
  pose: Pose
  play?: boolean
  devicePixels?: boolean
  fallback?: ReactNode
  className?: string
}

export function FigureCanvas({
  figure,
  pose,
  play,
  devicePixels,
  fallback,
  className
}: FigureProps) {
  const assets = useOfficeAssets()
  const ref = useRef<HTMLCanvasElement>(null)
  const [failed, setFailed] = useState(false)
  const key = frameKey(figure, pose, assets)
  // A preview changes the contents of the same company library in place.
  const revision = assets?.revision
  const input = useRef({ figure, pose })
  useLayoutEffect(() => {
    input.current = { figure, pose }
  })
  // oxlint-disable-next-line react-doctor/effect-needs-cleanup -- cleanup clears the redraw timer and fences async redraws.
  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) {
      return
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let timer = 0
    let active = true
    let prior = ''
    let decoding: Promise<void> | undefined
    const start = performance.now()
    const seed = expressionSeed(input.current.figure.id)
    function repaint(pending?: Promise<void>) {
      if (pending) {
        if (pending !== decoding) {
          decoding = pending
          void pending.then(() => {
            if (active && decoding === pending) {
              repaint()
            }
          })
        }
        return
      }
      decoding = undefined
      prior = ''
      draw()
    }
    function draw() {
      if (!canvas || !active) {
        return
      }
      const { figure: who, pose: base } = input.current
      const dynamic = play && !motion.matches && !document.hidden
      const t = dynamic ? (performance.now() - start) / 1000 : 0
      const walking = base.motion === 'walk'
      const working = base.motion === 'work' || base.motion === 'give'
      const poseNow = {
        ...base,
        ...(dynamic && phase(t, seed, working || base.mood === 'work')),
        speak: dynamic ? base.motion === 'speak' && speakingAt(t) : base.speak,
        step: dynamic && walking ? 1 + (Math.floor(t * 7) % 4) : base.step,
        beat: working ? (dynamic ? (t % 1.39 < 0.45 ? 0 : t % 1.39 < 0.71 ? 1 : 2) : 1) : base.beat
      }
      const next = frameKey(who, poseNow, assets)
      const firstPaint = prior === ''
      if (next !== prior && drawSampledFigure(canvas, who, poseNow, assets, repaint)) {
        prior = next
        canvas.hidden = false
        canvas.parentElement?.setAttribute('data-dressed', '')
        if (firstPaint) {
          setFailed(false)
        }
      }
      window.clearTimeout(timer)
      if (dynamic && prior && !decoding) {
        timer = window.setTimeout(draw, 82)
      }
    }
    // Resolve the portrait to its physical display size, including fractional DPI.
    const box = canvas.parentElement
    let observer: ResizeObserver | undefined
    if (box && typeof ResizeObserver !== 'undefined') {
      const resize = (pixels: number) => {
        const size = devicePixels || pixels <= 128 ? Math.min(256, Math.round(pixels)) : 256
        if (size > 0 && size !== canvas.width) {
          canvas.width = canvas.height = size
          repaint()
        }
      }
      if (devicePixels) {
        resize(box.getBoundingClientRect().width * window.devicePixelRatio)
      }
      observer = new ResizeObserver(([entry]) => {
        if (entry && active) {
          resize(entry.contentRect.width * window.devicePixelRatio)
        }
      })
      observer.observe(box, { box: 'device-pixel-content-box' })
    }
    draw()
    if (!prior && !decoding) {
      canvas.hidden = true
      canvas.parentElement?.removeAttribute('data-dressed')
      const ready = assets?.ready().catch(() => undefined) ?? Promise.resolve()
      void Promise.all([ready, prepareParts()]).then(() => {
        draw()
        if (active) {
          setFailed(!prior && !decoding)
        }
      })
    }
    if (play) {
      motion.addEventListener('change', draw)
      document.addEventListener('visibilitychange', draw)
    }
    return () => {
      active = false
      observer?.disconnect()
      window.clearTimeout(timer)
      motion.removeEventListener('change', draw)
      document.removeEventListener('visibilitychange', draw)
    }
  }, [assets, revision, key, play, devicePixels])
  const backup =
    failed && !fallback
      ? actionArt(
          expressionKey(
            figure.avatar,
            figure.maintenance ? 'maintenance' : figure.avatar === 13 ? 'boss' : undefined
          ),
          0
        )
      : null
  return (
    <span className={`yang-paper-figure ${className ?? ''}`} aria-hidden>
      {failed &&
        (fallback ?? (backup && <span className="absolute inset-0" style={sheetStyle(backup)} />))}
      <canvas ref={ref} width="256" height="256" hidden />
    </span>
  )
}
