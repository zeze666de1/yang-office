import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { useHostBots } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import { LazyNewBotDialog } from '@/components/bots/lazy-bot-dialogs'
import type { NewBotDialogProps } from '@/components/bots/new-bot-dialog-types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../../shared/execution-host/execution-host'
import { parseBotAvatar } from '../../../../../shared/bot-avatar'
import { HireLook, commitHireLook, useHireApplicant, type HireDraft } from '../expressions/HireLook'
import GrowthPortrait from '../growth/Portrait'
import { keepHirePicture } from './identity-faces'

type Props = Pick<
  NewBotDialogProps,
  'hosts' | 'initialProjectId' | 'initialName' | 'initialPurpose' | 'onOpenChange'
> & { temporary?: boolean }

// A role preview only. After creation the native ID selects the real wardrobe and personal files.
export function HirePreview({
  name,
  temporary,
  draft
}: {
  name?: string
  temporary?: boolean
  draft?: HireDraft
}) {
  const applicant = useHireApplicant({ name, draft: temporary ? undefined : draft })
  const person = { ...applicant, temporary }
  return (
    <span
      title={temporary ? '临时小精灵' : '岗位预览，入职后可在造型室换装'}
      className="inline-flex size-16 items-center justify-center rounded-[inherit] bg-(--yang-parchment)"
    >
      <GrowthPortrait person={person} className="size-14" large />
    </span>
  )
}

export function OfficeHire({ temporary, ...props }: Props) {
  const [profile] = useState(() => useAppStore.getState().activeOrcaProfileId)
  const bots = useHostBots(LOCAL_EXECUTION_HOST_ID)
  const [original] = useState(() => new Set(bots.map((bot) => bot.id)))
  const [draft, setDraft] = useState<HireDraft>()
  const [picked, setPicked] = useState(false)
  const finished = useRef(false)
  const name = props.initialName
  // As in welcome/hireRequest, wait for the owner's first message instead of starting a greeting.
  const localOnly = props.hosts?.length === 1 && props.hosts[0] === LOCAL_EXECUTION_HOST_ID
  function finish(open: boolean, made?: (typeof bots)[number]) {
    if (open || !made || made.hostId !== LOCAL_EXECUTION_HOST_ID) {
      return props.onOpenChange(open, made)
    }
    if (finished.current) {
      return
    }
    finished.current = true
    // Temporary hires also register a card or join a group in the caller's current profile.
    if (
      !profile ||
      profile !== useAppStore.getState().activeOrcaProfileId ||
      original.has(made.id)
    ) {
      toast.info('入职期间档案或名册已变动，请回原公司核对工牌。')
      return props.onOpenChange(false)
    }
    if (picked) {
      keepHirePicture(profile, made)
    } else if (
      draft &&
      !temporary &&
      !made.avatarColor &&
      !made.avatarOutfit &&
      (!made.avatar || parseBotAvatar(made.avatar)?.kind === 'mascot')
    ) {
      let saved = false
      try {
        // The hire picker selects parts only. Its preview avatar belongs to the
        // placeholder ID, so let the roster assign the new employee's base look.
        saved = commitHireLook(made, { scope: draft.scope, parts: draft.parts }, profile)
      } catch {
        // Creation already succeeded. Keep the staff card accessible for a retry.
      }
      if (!saved) {
        toast.info('新同事已入职，造型未能保存。可以在工牌里打开造型室。')
      }
    }
    props.onOpenChange(false, made)
  }
  return (
    <LazyNewBotDialog
      {...props}
      open
      takingOver={localOnly ? true : undefined}
      onOpenChange={finish}
      localHire={{
        title: temporary ? '临时小精灵入职' : '新同事入职',
        preview: !picked && <HirePreview name={name} temporary={temporary} draft={draft} />,
        onPick: () => {
          setPicked(true)
          setDraft(undefined)
        },
        dirty: !!draft,
        look: (disabled) =>
          !temporary &&
          !picked && <HireLook name={name} draft={draft} onChange={setDraft} disabled={disabled} />
      }}
    />
  )
}
