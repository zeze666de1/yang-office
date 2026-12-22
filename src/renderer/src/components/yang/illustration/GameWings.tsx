import './wings.css'

function wingTheme(roomKey: string) {
  switch (roomKey) {
    case 'design':
    case 'drawing':
    case 'knowledge':
    case 'delivery':
      return 'studio'
    case 'boss':
    case 'manager':
    case 'quality':
    case 'discovery':
    case 'project':
      return 'bridge'
    case 'maintenance':
    case 'production':
    case 'engine':
    case 'equipment':
    case 'wiring':
      return 'works'
    default:
      return 'house'
  }
}

export function GameWings({ roomKey }: { roomKey: string }) {
  return <div className="ga-wings" data-wings={wingTheme(roomKey)} aria-hidden="true" />
}

export default GameWings
