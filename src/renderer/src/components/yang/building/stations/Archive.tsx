import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, LibraryBig, RefreshCw } from 'lucide-react'
import { copyClipboardText } from '@/lib/clipboard/copy-clipboard-text'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { Bookcase } from './Bookcase'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import type { Delivery } from '../../../../../../shared/yang-deliveries'
import type {
  KnowledgeBookmark,
  KnowledgeSource,
  KnowledgeScope,
  KnowledgeTarget
} from '../../../../../../shared/yang-knowledge'
import { knowledgeRoom } from '../../../../../../shared/yang-knowledge/room'
import type { Company } from '../../company/roster'
import { request } from '../../knowledge/request'
import type { PlayItem } from '../../play'
import type { Navigate } from '../places'

type Index = { target: KnowledgeTarget; entries: KnowledgeBookmark[]; sources: KnowledgeSource[] }
type Trigger = { button: HTMLButtonElement; spot: string }
type Book = { item: PlayItem; entry?: KnowledgeBookmark; row?: Delivery }

// Follow the curved shelves in archive.png. Leave the middle of the tree free for the shelf action.
const shelf = [
  [30, 7.5],
  [33.9, 9],
  [37.8, 10.7],
  [64, 10.7],
  [67.9, 9],
  [71.8, 7.5]
]

function display(
  rows: readonly Delivery[],
  entries: KnowledgeBookmark[],
  sources: KnowledgeSource[]
): Book[] {
  const books: Book[] = []
  const recentlyPinned = entries.toReversed()
  const copies = rows.slice().sort((a, b) => b.recorded - a.recorded)
  function book(entry?: KnowledgeBookmark, row?: Delivery) {
    const slot = shelf[books.length]
    if (!slot || (!entry && !row)) {
      return
    }
    const [x, y] = slot
    const source = entry && sources.find((s) => s.id === entry.sourceId)
    const title = entry
      ? entry.shared
        ? entry.title
        : [`个人书签 ${books.length + 1}`, source?.name].filter(Boolean).join(' · ')
      : row?.filename
    const item: PlayItem = {
      id: entry ? `archive/mark/${entry.id}` : `archive/copy/${row?.id}`,
      label: `${entry ? '原库' : '留版'} · ${title || '未命名'}`,
      kind: 'book',
      anchor: 'shelf',
      zone: [x, y, 3.8, 12]
    }
    books.push({ item, entry, row })
  }
  const reserved = copies.length ? 3 : shelf.length
  for (const entry of recentlyPinned.slice(0, reserved)) {
    book(entry)
  }
  for (const row of copies.slice(0, shelf.length - books.length)) {
    book(undefined, row)
  }
  for (const entry of recentlyPinned.slice(reserved, shelf.length)) {
    book(entry)
  }
  return books
}

function ReadBook({
  entry,
  target,
  source,
  browse,
  onCloseAutoFocus,
  refresh
}: {
  entry: KnowledgeBookmark
  target: KnowledgeTarget
  source?: KnowledgeSource
  browse: () => void
  onCloseAutoFocus: (event: Event) => void
  refresh: () => void
}) {
  const [edition, setEdition] = useState<{ text?: string; error?: string }>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let live = true
    void request({
      ...target,
      action: 'reopen',
      sourceId: entry.sourceId,
      taskId: entry.taskId,
      id: entry.id
    }).then((r) => {
      if (!live) {
        return
      }
      if (r.action === 'read') {
        setEdition({ text: r.text })
      } else {
        setEdition({
          error:
            r.action === 'error' && r.reason === 'expired'
              ? '原文已经更新，这一版不再作为当前依据。请回原库核对新版。'
              : '当前版本或权限未能确认。可以重试，其他书仍可逐本查阅。'
        })
        refresh()
      }
    })
    return () => {
      live = false
    }
  }, [entry.id, entry.sourceId, entry.taskId, target, attempt, refresh])
  return (
    <DialogContent
      surface="yang-paper"
      onCloseAutoFocus={onCloseAutoFocus}
      scrollable
      className="max-h-[85vh] max-w-[92vw] sm:max-w-xl"
    >
      <DialogHeader>
        <DialogTitle className="break-all">{entry.title}</DialogTitle>
        <DialogDescription className="break-all">
          {source?.name ?? '原库'} · {entry.taskId ? '当前话题' : '当前项目'} ·{' '}
          {entry.shared ? '自动引用' : '手动查看'}
          <br />
          {entry.reference}
        </DialogDescription>
      </DialogHeader>
      {!edition ? (
        <p role="status">正在核对原版…</p>
      ) : edition.error ? (
        <p role="alert" className="text-sm text-destructive">
          {edition.error}
        </p>
      ) : (
        <article className="scrollbar-sleek max-h-[45vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border bg-card p-3 text-sm leading-relaxed select-text">
          {edition.text}
        </article>
      )}
      <div className="flex flex-wrap gap-2">
        {edition?.text && (
          <Button
            variant="outline"
            onClick={() =>
              void copyClipboardText({
                text: [entry.title, source?.name, entry.reference, '', edition.text].join('\n'),
                successMessage: '已复制原文和出处，可粘贴到会话。',
                failureMessage: '复制失败'
              })
            }
          >
            复制原文和出处
          </Button>
        )}
        <Button onClick={browse}>
          <LibraryBig />
          翻档案
        </Button>
        <Button
          variant="outline"
          disabled={!edition}
          onClick={() => {
            setEdition(undefined)
            retry((n) => n + 1)
          }}
        >
          {edition?.error ? <RefreshCw /> : <BookOpen />}回原库核对
        </Button>
      </div>
    </DialogContent>
  )
}

// List metadata only. A click must still reopen the exact bookmark through the main-process
// authorization and revision checks. Never try a different employee when that binding fails.
export function useArchive(
  enabled: boolean,
  company: Company,
  initialPerson: string | undefined,
  initialRoom: string | undefined,
  rows: readonly Delivery[],
  go: Navigate
) {
  const { directory, groups, problem } = company
  const profile = useAppStoreKey('activeOrcaProfileId')
  const origin = JSON.stringify([profile, enabled, initialPerson, initialRoom])
  const [pinned, setPinned] = useState<{ origin: string; scope: KnowledgeScope }>()
  const [picking, select] = useState<{ origin: string; trigger?: Trigger }>()
  const { personId, projectId } =
    pinned?.origin === origin ? pinned.scope : { personId: initialPerson, projectId: initialRoom }
  const anchor =
    enabled && personId && projectId && !problem
      ? knowledgeRoom(groups, directory, { personId, projectId })
      : null
  const owner = anchor?.personId
  const project = anchor?.projectId
  const task = anchor?.taskId
  const target = useMemo(
    () =>
      profile && owner && project
        ? { personId: owner, projectId: project, taskId: task }
        : undefined,
    [profile, owner, project, task]
  )
  const [index, setIndex] = useState<Index>()
  const [choice, choose] = useState<{
    target: KnowledgeTarget
    id: string
    trigger?: Trigger
  }>()
  const resume = useRef<Trigger | null>(null)
  const [revision, revise] = useState(0)
  const refresh = useCallback(() => revise((v) => v + 1), [])
  useEffect(() => {
    if (!target) {
      return
    }
    let live = true
    void Promise.all([
      request({ ...target, action: 'bookmarks' }),
      request({ personId: target.personId, projectId: target.projectId, action: 'list' })
    ]).then(([marks, sources]) => {
      if (live) {
        setIndex({
          target,
          entries: marks.action === 'bookmarks' ? marks.items : [],
          sources: sources.action === 'list' ? sources.sources : []
        })
      }
    })
    window.addEventListener('focus', refresh)
    return () => {
      live = false
      window.removeEventListener('focus', refresh)
    }
  }, [target, revision, refresh])
  const current = index?.target === target && target ? index : undefined
  const books = enabled
    ? display(
        projectId ? rows.filter((r) => r.room === projectId) : rows,
        current?.entries ?? [],
        current?.sources ?? []
      )
    : []
  const entry =
    choice && choice.target === target
      ? current?.entries.find((e) => e.id === choice.id)
      : undefined
  function returnFocus(event: Event) {
    const trigger = resume.current
    const button = trigger?.button
    resume.current = null
    if (
      button?.isConnected &&
      button.dataset.spot === trigger?.spot &&
      !button.disabled &&
      !button.closest('[inert]') &&
      document.activeElement === document.body
    ) {
      event.preventDefault()
      button.focus({ preventScroll: true })
    }
  }
  function open(id: string, spot = id, rememberBook?: (spot: string) => void) {
    if (!enabled) {
      return false
    }
    const button = document.activeElement
    const trigger =
      button instanceof HTMLButtonElement &&
      button.dataset.spot === spot &&
      button.matches(':focus-visible')
        ? { button, spot }
        : undefined
    if (id === 'shelf') {
      select({ origin, trigger })
      return true
    }
    if (id === 'book' && trigger) {
      rememberBook?.(spot)
    }
    if (!id.startsWith('archive/')) {
      return false
    }
    const picked = books.find((b) => b.item.id === id)
    if (picked?.row) {
      go('gallery', { itemId: picked.row.id, projectId: picked.row.room })
    } else if (picked?.entry && target) {
      choose({ target, id: picked.entry.id, trigger })
    }
    return true
  }
  const dialog =
    enabled && picking?.origin === origin ? (
      <Bookcase
        company={company}
        personId={personId}
        projectId={projectId}
        close={() => {
          resume.current = picking.trigger ?? null
          select(undefined)
        }}
        onCloseAutoFocus={returnFocus}
        apply={(scope) => {
          setPinned({ origin, scope })
          select(undefined)
          refresh()
        }}
        browse={(scope) => {
          select(undefined)
          go('knowledge', scope)
        }}
      />
    ) : entry && target && profile ? (
      <Dialog
        open
        onOpenChange={() => {
          // Only a normal dismissal returns to the shelf. Navigation and removal unmount it too.
          resume.current = choice?.trigger ?? null
          choose(undefined)
          refresh()
        }}
      >
        <ReadBook
          key={entry.id}
          entry={entry}
          target={target}
          source={current?.sources.find((s) => s.id === entry.sourceId)}
          refresh={refresh}
          onCloseAutoFocus={returnFocus}
          browse={() => {
            choose(undefined)
            go('knowledge', {
              personId,
              projectId,
              bookmark: { profile, id: entry.id, sourceId: entry.sourceId, taskId: entry.taskId }
            })
          }}
        />
      </Dialog>
    ) : null
  return { items: books.map((b) => b.item), open, dialog }
}
