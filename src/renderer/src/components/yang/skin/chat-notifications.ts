import { toast } from 'sonner'
import { setNotificationCardLayoutVar } from '@/lib/notifications/notification-card-layout-vars'
import { NOTIFICATION_INPUT_INSET_VAR } from '@/lib/notifications/notification-card-stack-height'

// A phone sheet may be in a later portal than Sonner, above an open desktop chat.
// Use the same published inset for both card and toast stacks, independent of DOM order.
const offsets = new Map<HTMLElement, number>()

function publish() {
  const offset = Math.max(0, ...offsets.values())
  setNotificationCardLayoutVar(NOTIFICATION_INPUT_INSET_VAR, offset ? `${offset}px` : null)
}

export function dismissQuestionToast(id?: string) {
  if (!id) {
    return
  }
  for (const notice of toast.getToasts()) {
    if (notice.id === `yang:q/${id}` || notice.id === `yang:ask/${id}`) {
      toast.dismiss(notice.id)
    }
  }
}

// The room button can stay mounted underneath a dialog. Only a reachable shortcut counts.
export function isQuestionShortcut(id: string) {
  const button = document.querySelector<HTMLButtonElement>('[data-office-question]')
  if (button?.dataset.officeQuestion !== id || button.disabled) {
    return false
  }
  const { x, y, width, height } = button.getBoundingClientRect()
  return (
    width > 0 &&
    height > 0 &&
    button.contains(document.elementFromPoint(x + width / 2, y + height / 2))
  )
}

// The mailbox occupies 30rem. Leave another 12rem for a readable alert and its margins.
export function hasPhoneNoticeSpace() {
  return window.matchMedia('(min-width: 42rem)').matches
}

// Leave other requests actionable beside the phone. On smaller screens reserve the dial.
export function keepPhoneNavigationClear(nav: HTMLElement | null) {
  const sheet = nav?.closest<HTMLElement>('[data-cube-page]')
  if (!nav || !sheet) {
    return undefined
  }
  const measure = () => {
    const width = sheet.offsetWidth
    const beside = hasPhoneNoticeSpace()
    setNotificationCardLayoutVar('--yo-phone-gap', beside ? `${width + 16}px` : null)
    const inset = Math.ceil(window.innerHeight - nav.getBoundingClientRect().top) + 12
    offsets.set(nav, beside ? 0 : inset)
    publish()
  }
  const resize = new ResizeObserver(measure)
  resize.observe(nav)
  resize.observe(sheet)
  window.addEventListener('resize', measure)
  measure()
  return () => {
    resize.disconnect()
    window.removeEventListener('resize', measure)
    setNotificationCardLayoutVar('--yo-phone-gap', null)
    offsets.delete(nav)
    publish()
  }
}

export function keepComposerClear(host: HTMLDivElement | null) {
  if (!host) {
    return undefined
  }
  let card: HTMLElement | null = null
  const phone = host.closest('[data-cube-page="chat"]')
  const measure = () => {
    const rect = card?.getBoundingClientRect()
    // A compact phone footer can gain one line before the next ResizeObserver delivery.
    const gap = phone ? 44 : 12
    const inset = rect?.height && rect.width ? Math.ceil(window.innerHeight - rect.top) + gap : 0
    offsets.set(host, inset)
    publish()
  }
  const resize = new ResizeObserver(measure)
  resize.observe(host)
  const locate = () => {
    if (card && host.contains(card)) {
      return
    }
    const next = host.querySelector<HTMLElement>('[data-office-chat] .native-chat-composer-card')
    if (card === next) {
      return
    }
    if (card) {
      resize.unobserve(card)
    }
    card = next
    if (card) {
      resize.observe(card)
    }
    measure()
  }
  // The native editor mounts lazily and is replaced when switching conversations.
  const changes = new MutationObserver(locate)
  changes.observe(host, { childList: true, subtree: true })
  locate()
  host.addEventListener('scroll', measure)
  window.addEventListener('resize', measure)
  return () => {
    host.removeEventListener('scroll', measure)
    window.removeEventListener('resize', measure)
    resize.disconnect()
    changes.disconnect()
    offsets.delete(host)
    publish()
  }
}
