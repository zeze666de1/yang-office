import { ImagePlus, ImageUp, Palette } from 'lucide-react'
import { useNativeChatPickerFocusReturn } from '@/components/native-chat/composer/focus/native-chat-picker-focus-return'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { prefillArtDraft, type ArtAction } from './art-draft'

export function ArtDraftMenu({
  scopeKey,
  agent,
  disabled,
  hasImage,
  acceptsImages,
  onAttach,
  focusComposer,
  closeOverflow
}: {
  scopeKey: string
  agent?: string
  disabled: boolean
  hasImage: boolean
  acceptsImages: boolean
  onAttach: () => void
  focusComposer?: () => void
  closeOverflow?: () => void
}): React.JSX.Element {
  const locale = useIntlLocale()
  const t = useTranslate()
  const label = t('yangOffice.art.menu', 'Create or edit an image')
  const { triggerRef, notePick, onInteractOutside, onCloseAutoFocus } =
    useNativeChatPickerFocusReturn(focusComposer)
  const pick = (action: ArtAction): void => {
    notePick()
    prefillArtDraft(scopeKey, action, { agent, locale })
    if (action === 'edit' && !hasImage) {
      onAttach()
    }
    closeOverflow?.()
  }
  return (
    <DropdownMenu modal={false}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              ref={triggerRef}
              type="button"
              variant="ghost"
              size={closeOverflow ? 'sm' : 'icon-sm'}
              aria-label={label}
              disabled={disabled}
              className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            >
              <Palette className="size-4" />
              {closeOverflow && label}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        {!closeOverflow && (
          <TooltipContent side="top" sideOffset={4}>
            {label}
          </TooltipContent>
        )}
      </Tooltip>
      <DropdownMenuContent
        align="start"
        side="top"
        onInteractOutside={onInteractOutside}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DropdownMenuLabel>
          {t(
            'yangOffice.art.hint',
            'Start with a draft. Image generation depends on the current engine.'
          )}
        </DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => pick('draw')}>
          <ImagePlus />
          {t('yangOffice.art.create', 'Create an image')}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!acceptsImages} onSelect={() => pick('edit')}>
          <ImageUp />
          {!acceptsImages
            ? t('yangOffice.art.noImages', 'Images unavailable in this chat')
            : hasImage
              ? t('yangOffice.art.edit', 'Edit attached image')
              : t('yangOffice.art.attach', 'Attach and edit an image')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
