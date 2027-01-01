import { useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger
} from '@/components/ui/context-menu'
import { GameArt } from '../illustration'
import type { WorkAttachment, WorkTarget } from '../works'

export type { WorkAttachment, WorkTarget }
export type ChangeOptions = {
  intent?: 'make' | 'repair' | 'structure' | 'expand'
  preview?: ReactNode
  attachments?: WorkAttachment[]
  description?: string
  orderId?: string
  scope?: 'part' | 'whole'
  onChoose?: () => void
}
export type ChangeDraft = ChangeOptions & { target: WorkTarget }
export const studioEvent = 'yang:studio:open'

export function openChange(target: WorkTarget, options: ChangeOptions = {}) {
  window.dispatchEvent(
    new CustomEvent<ChangeDraft>(studioEvent, { detail: { ...options, target } })
  )
}

export function openLayout(instanceId?: string) {
  window.dispatchEvent(new CustomEvent('yang:studio:layout', { detail: instanceId }))
}

export function useOpenLayoutFromSpot(paused: boolean) {
  const layoutTrigger = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    if (paused) {
      return
    }
    const button = layoutTrigger.current
    layoutTrigger.current = null
    if (
      button?.isConnected &&
      !button.closest('[inert]') &&
      document.activeElement === document.body
    ) {
      button.focus({ preventScroll: true })
    }
  }, [paused])
  return (id: string, instanceId: string) => {
    // The room is inert while arranging. Resume at the same keyboard target only.
    const button = document.activeElement
    layoutTrigger.current =
      button instanceof HTMLButtonElement &&
      button.dataset.spot === id &&
      button.matches(':focus-visible')
        ? button
        : null
    return openLayout(instanceId)
  }
}

type Entry = ChangeDraft & { label?: string }

export function ChangeButton({ target, label = '改这里', ...options }: Entry) {
  return (
    <Button
      size="sm"
      variant="outline"
      aria-label={`${label} · ${target.label}`}
      onClick={() => openChange(target, options)}
    >
      <GameArt name="design" size={21} />
      {label}
    </Button>
  )
}

export function ChangeMenu({
  target,
  children,
  label = '改这里',
  ...options
}: Entry & { children: ReactElement }) {
  const trigger = useRef<HTMLSpanElement>(null)
  const held = useRef(false)
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) {
          held.current = true
        }
      }}
    >
      <ContextMenuTrigger
        asChild
        ref={trigger}
        title={`${target.label} · 右键或长按可${label}`}
        aria-keyshortcuts="Shift+F10"
        onPointerDown={() => {
          held.current = false
        }}
        onMouseDown={(event) => {
          // Chromium synthesizes a mouse press on touch release. Keep focus in the menu.
          if (held.current && event.button === 0) {
            event.preventDefault()
          }
        }}
        onClickCapture={(event) => {
          if (held.current && event.detail > 0) {
            event.preventDefault()
            event.stopPropagation()
            held.current = false
          }
        }}
      >
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent data-yo-palette="chat">
        <ContextMenuItem
          onSelect={() => {
            trigger.current?.focus({ preventScroll: true })
            openChange(target, options)
          }}
        >
          <GameArt name="design" size={22} />
          {label} · {target.label}
        </ContextMenuItem>
        {options.onChoose && (
          <ContextMenuItem onSelect={options.onChoose}>
            <GameArt name="gear" size={22} />
            选现成的
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  )
}
