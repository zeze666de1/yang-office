import { Suspense } from 'react'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { Sheet, SheetContent, SheetTitle, SheetHeader } from '@/components/ui/sheet'
import type { Bot } from '../../../../../shared/bot-types'
import type { BotGroup } from '../../../../../shared/bots/bot-group'

const GroupItems = lazy(() =>
  import('@/components/bots/BotGroupItemsPanel').then((m) => ({ default: m.BotGroupItemsPanel }))
)
const PersonItems = lazy(() =>
  import('@/components/bots/BotActivityPanel').then((m) => ({ default: m.BotActivityForBot }))
)
const ItemView = lazy(() =>
  import('@/components/bots/items/BotItemView').then((m) => ({ default: m.BotItemView }))
)

export function ItemSheet({
  group,
  person,
  item,
  close
}: {
  group?: BotGroup
  person?: Bot
  item?: string
  close: () => void
}) {
  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) {
          close()
        }
      }}
    >
      <SheetContent
        side="right"
        data-yo-portal="items"
        surface="yang-paper"
        className="w-full sm:max-w-md"
        aria-describedby={undefined}
      >
        <SheetHeader>
          <SheetTitle>{group?.name ?? person?.name} · 事项与待答</SheetTitle>
        </SheetHeader>
        <Suspense
          fallback={
            <p role="status" className="p-4 text-sm">
              正在核对待答…
            </p>
          }
        >
          {person && item ? (
            <ItemView key={item} bot={person} uid={item} onGone={close} />
          ) : group ? (
            <GroupItems key={group.id} group={group} />
          ) : (
            person && <PersonItems key={person.id} bot={person} />
          )}
        </Suspense>
      </SheetContent>
    </Sheet>
  )
}
