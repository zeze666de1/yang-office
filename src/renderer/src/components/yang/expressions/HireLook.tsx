import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Bot } from '../../../../../shared/bot-types'
import { parseBotAvatar } from '../../../../../shared/bot-avatar'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { examples, officeRoster } from '../../../../../shared/yang-company/directory'
import { useDirectory } from '../company/directory-store'
import { growthPortraitArt } from '../growth/Portrait'
import { temperament } from '../growth/temperament'
import { officeOutfits } from '../growth/wardrobe'
import { scenes } from '../scene/art'
import { themeFor } from '../scene/layout'
import { lifeScope, readCostume } from '../life/preferences'
import { FigureCanvas } from './Figure'
import { catalogue, partFor, slots } from './catalogue'
import { readLook, saveLook, type LookDraft } from './looks'
import './portrait.css'
import './hire.css'

const choices = ['hair', 'dye', 'skin', 'visage', 'coat', 'glasses', 'pin'] as const
type Choice = (typeof choices)[number]
export type HireDraft = LookDraft & { scope: string }
type Preview = { name?: string; draft?: HireDraft }
type Props = Preview & {
  disabled?: boolean
  onChange: (draft: HireDraft | undefined) => void
}

// The badge, mirror and default sample need the same starting trait, without
// saving an inferred face as a manual choice.
export function useHireApplicant({ name, draft }: Preview) {
  const { directory } = useDirectory()
  const example = examples.find(([, , title]) => title === name)
  const id = `preview/${example?.[0] ?? 'member'}`
  const [applicant] = officeRoster(directory, [{ id, name: name || '新同事' }], [])
  const { departmentId, position } = applicant.profile
  const role = { ...applicant, departmentId, position }
  const { trait } = temperament(role, [], [], [])
  const { avatar, uniform } = officeOutfits([applicant], [], {}).get(id)!
  const chosen = draft?.scope === lifeScope() ? draft : undefined
  return {
    ...role,
    trait,
    avatar: chosen?.avatar ?? avatar,
    uniform: { ...uniform, parts: chosen?.parts }
  }
}

// A draft lives only in the hiring dialog. A successful local creation supplies the first real ID.
export function commitHireLook(
  made: Pick<Bot, 'hostId' | 'id' | 'avatar'> | undefined,
  draft: HireDraft | undefined,
  profile?: string | null
): boolean {
  if (
    !made ||
    !profile ||
    !draft?.scope ||
    !made.id.trim() ||
    made.id.startsWith('preview/') ||
    made.hostId !== LOCAL_EXECUTION_HOST_ID ||
    !Object.keys(draft.parts).length ||
    draft.scope !== lifeScope(profile) ||
    readCostume(made.id)
  ) {
    return false
  }
  const native = parseBotAvatar(made.avatar)
  if (native && native.kind !== 'mascot') {
    return false
  }
  return !!saveLook(made.id, draft, readLook(made.id).version)
}

export function HireLookPreview(props: Preview) {
  const person = useHireApplicant(props)
  return (
    <span className="yang-hire-preview inline-flex size-16 items-center justify-center rounded-[inherit]">
      <FigureCanvas
        figure={growthPortraitArt({ person }).figure}
        pose={{ motion: 'listen', close: true, builtin: 'set' }}
      />
    </span>
  )
}

export function HireLook({ name, draft, onChange, disabled }: Props) {
  const [open, setOpen] = useState(false)
  const [slot, setSlot] = useState<Choice>('hair')
  const panel = useId()
  const scope = lifeScope()
  const current = draft?.scope === scope ? draft : undefined
  const applicant = useHireApplicant({ name, draft: current })
  const { figure: person } = growthPortraitArt({ person: applicant })
  const scene = themeFor(examples.find(([, , title]) => title === name)?.[1] ?? '设计')
  const selected = current?.parts[slot] ?? 'original'
  const summary = choices
    .map((key) => partFor(key, current?.parts[key])?.label)
    .filter(Boolean)
    .join(' · ')
  function pick(value: string) {
    const parts = { ...current?.parts }
    if (value === 'original') {
      delete parts[slot]
    } else {
      parts[slot] = value
    }
    onChange(
      Object.keys(parts).length
        ? {
            parts,
            scope,
            avatar: person.maintenance ? undefined : person.avatar
          }
        : undefined
    )
  }
  return (
    <fieldset className="yang-hire-look" aria-label="入职造型" disabled={disabled || !scope}>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="xs"
          variant="outline"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen(!open)}
        >
          {open ? '收起造型' : '挑个造型'}
        </Button>
        <span className="min-w-0 flex-1 truncate text-xs" title={summary}>
          {summary || '发型、肤色、眉眼和衣装等'}
        </span>
        {current && (
          <Button type="button" size="xs" variant="ghost" onClick={() => onChange(undefined)}>
            恢复原样
          </Button>
        )}
      </div>
      {open && (
        <div id={panel} className="yang-hire-desk">
          <div className="yang-hire-mirror">
            <span
              className="yang-hire-scene"
              style={{ backgroundImage: `url("${scenes[scene]}")` }}
            />
            <FigureCanvas figure={person} pose={{ motion: 'idle', builtin: 'set' }} play />
          </div>
          <div className="min-w-0">
            <div className="yang-hire-tabs" role="group" aria-label="选部位">
              {choices.map((key) => (
                <Button
                  type="button"
                  key={key}
                  size="xs"
                  variant="ghost"
                  aria-pressed={slot === key}
                  onClick={() => setSlot(key)}
                >
                  {slots[key]}
                </Button>
              ))}
            </div>
            <div
              key={slot}
              className="yang-hire-parts"
              role="group"
              aria-label={`选${slots[slot]}`}
            >
              {catalogue
                .filter((p) => p.slot === slot)
                .map((p) => (
                  <Button
                    type="button"
                    key={p.id}
                    variant="ghost"
                    size="xs"
                    aria-pressed={selected === p.id}
                    onClick={() => pick(p.id)}
                  >
                    {p.swatch ? (
                      <span className="yang-hire-swatch" style={{ backgroundColor: p.swatch }} />
                    ) : (
                      <FigureCanvas
                        figure={{
                          ...person,
                          parts: { ...person.parts, [slot]: p.id === 'original' ? undefined : p.id }
                        }}
                        pose={{
                          motion: 'listen',
                          close: slot !== 'coat',
                          builtin: slot === 'visage' ? slot : 'set'
                        }}
                      />
                    )}
                    <span>{p.label}</span>
                  </Button>
                ))}
            </div>
          </div>
        </div>
      )}
    </fieldset>
  )
}
