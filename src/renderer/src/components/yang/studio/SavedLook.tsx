import { useOfficeAssets } from '../assets'
import type { OfficePerson } from '../company/roster'
import { TryLook } from '../expressions/Atelier'
import { lookSlots } from '../expressions/catalogue'
import { readLook } from '../expressions/looks'
import { useGrowth } from '../growth/use-growth'
import { Original, type OriginalProps } from './Original'

// A work order stores the base outfit, not an unsaved fitting or its animation frame.
export default function SavedLook({ person, ...props }: OriginalProps & { person?: OfficePerson }) {
  const assets = useOfficeAssets()
  const roster = useGrowth(person ? [person] : [])
  const { target } = props.draft
  const part = lookSlots.find((key) => key === target.part)
  const card = target.botId && roster.get(target.botId)
  if (!card || !part || !assets || card.id !== person?.id) {
    return <Original {...props} />
  }
  const base = readLook(card.id)
  const frame = assets.frame({ botId: card.id, part })
  if (
    base.version !== target.version ||
    (frame?.ref.partId ?? base.parts[part] ?? 'original') !== target.kindId ||
    lookSlots.some((key) => assets.frame({ botId: card.id, part: key })?.state === 'preview')
  ) {
    return <Original {...props} />
  }
  const preview = (
    <span className="block size-32">
      <TryLook card={card} draft={base} />
    </span>
  )
  return (
    <Original {...props} draft={{ ...props.draft, preview }}>
      {props.children}
      <p>图中是原版穿搭，试穿想法见原单。</p>
    </Original>
  )
}
