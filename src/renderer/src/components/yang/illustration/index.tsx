import type { CSSProperties } from 'react'
import { cn } from '@/lib/class-names'
import { gameArtFrames, type GameArtName } from './atlas'
import './skin.css'

export { gameArtFrames, type GameArtName }

export type GameArtProps = {
  name: GameArtName
  size?: number | string
  className?: string
  style?: CSSProperties
  title?: string
}

export function GameArt({ name, size, className, style, title }: GameArtProps) {
  const {
    url,
    width,
    height,
    rect: [x, y, w, h]
  } = gameArtFrames[name]
  return (
    <span
      className={cn('ga-art', className)}
      data-art={name}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      title={title}
      style={{
        width: size,
        height: size,
        backgroundImage: `url("${url}")`,
        backgroundSize: `${(100 * width) / w}% ${(100 * height) / h}%`,
        backgroundPosition: `${(100 * x) / (width - w)}% ${(100 * y) / (height - h)}%`,
        ...style
      }}
    />
  )
}

export default GameArt
