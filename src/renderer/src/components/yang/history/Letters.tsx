import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { HistoryBridge, HistoryPage, HistoryRequest } from '../../../../../shared/yang-history'
import { GameArt } from '../illustration'
import { Attachments } from './Attachments'
import { dateLabel, pageText, useLetters } from './reader'

type Props = { botId: string; name: string; read: HistoryBridge }
type Request = Omit<HistoryRequest, 'botId'>
type Navigation = { request: Request; results?: Request; original?: Request }
type PageProps = {
  read: HistoryBridge
  page: HistoryPage
  name: string
  view: Navigation
  change: (view: Navigation) => void
}

function Passage({ value, query }: { value: string; query?: string }) {
  const at = query ? value.toLowerCase().indexOf(query.toLowerCase()) : -1
  if (at < 0 || !query) {
    return value
  }
  return (
    <>
      {value.slice(0, at)}
      <mark>{value.slice(at, at + query.length)}</mark>
      {value.slice(at + query.length)}
    </>
  )
}

function Page({ page, name, read, view, change }: PageProps) {
  const { request, results, original } = view
  const { rows, revision, matches, start, total } = page
  const end = start + rows.length
  const text = request.window?.kind === 'part'
  const focus = request.window?.kind === 'around' ? request.window.at : null
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const area = panel.current
    if (!area) {
      return
    }
    const selected = area.querySelector<HTMLElement>('[aria-current=true]')
    area.scrollTop = selected
      ? Math.max(0, selected.offsetTop - area.clientHeight / 3)
      : !request.window && !request.query && !request.day
        ? area.scrollHeight
        : 0
  }, [page, request])
  const turn = (window: HistoryRequest['window']) =>
    change({ ...view, request: { ...(results ? {} : request), window, revision } })
  return (
    <>
      <div className="yh-controls" role="status">
        <span className="flex-1">
          {text
            ? '分段阅读'
            : results
              ? '原话前后'
              : request.query || request.day
                ? '找到'
                : '旧私聊'}
          {text ? '' : ` ${matches} 条`}
          {matches !== total && !text && ` · 共 ${total} 条`}
        </span>
        {original ? (
          <Button
            size="xs"
            variant="outline"
            onClick={() => change({ request: original, results })}
          >
            回到这一页
          </Button>
        ) : results ? (
          <Button size="xs" variant="outline" onClick={() => change({ request: results })}>
            回到查找结果
          </Button>
        ) : null}
        {!text && matches > 0 && (
          <>
            <span>
              {start + 1}–{end}
            </span>
            <Button
              size="xs"
              variant="outline"
              disabled={!start}
              onClick={() => turn({ kind: 'before', at: start })}
            >
              更早
            </Button>
            <Button
              size="xs"
              variant="outline"
              disabled={end >= matches}
              onClick={() => turn({ kind: 'after', at: end - 1 })}
            >
              往后
            </Button>
          </>
        )}
      </div>
      {!matches && (
        <p className="ga-scroll p-4 text-sm">
          {total ? '这次没找到。换个词或放宽日期试试。' : '这份旧档里没有这位同事的可见私聊。'}
        </p>
      )}
      <div className="yh-letters scrollbar-sleek" ref={panel} aria-label="旧私聊正文">
        {rows.map((line) => {
          const { index, part, parts } = line
          const owner = line.role === 'user'
          const open = (target: number) =>
            change({
              ...view,
              original: original ?? { ...request, revision },
              request: {
                revision,
                query: request.query,
                window: { kind: 'part', at: index, part: target }
              }
            })
          return (
            <article key={index} data-speaker={line.role} aria-current={focus === index}>
              <div className="yh-controls">
                <b>{owner ? '我' : name}</b>
                <span>
                  第 {index + 1} 条 · {dateLabel(line.at)}
                </span>
                {!text && !results && (request.query || request.day) && (
                  <Button
                    size="xs"
                    variant="outline"
                    className="ml-auto"
                    onClick={() =>
                      change({
                        results: { ...request, revision },
                        request: {
                          revision,
                          query: request.query,
                          window: { kind: 'around', at: index }
                        }
                      })
                    }
                  >
                    看前后
                  </Button>
                )}
              </div>
              <p dir="auto">
                <Passage
                  value={line.text}
                  query={request.query ?? results?.query ?? original?.query}
                />
              </p>
              {line.files?.length ? (
                <Attachments
                  files={line.files}
                  at={index}
                  botId={page.botId}
                  revision={revision}
                  read={read}
                />
              ) : null}
              {parts > 1 && (
                <div className="yh-controls mt-2">
                  <span>
                    第 {part + 1}/{parts} 段
                  </span>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={!part}
                    onClick={() => open(part - 1)}
                  >
                    上一段
                  </Button>
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={part + 1 >= parts}
                    onClick={() => open(part + 1)}
                  >
                    下一段
                  </Button>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </>
  )
}

export function Letters({ botId, name, read }: Props) {
  const [word, setWord] = useState('')
  const [day, setDay] = useState('')
  const [view, change] = useState<Navigation>({ request: {} })
  const result = useLetters(botId, read, view.request)
  const reset = () => {
    setWord('')
    setDay('')
    change({ request: {} })
  }
  return (
    <section className="yh-book ga-panel">
      <div className="yh-controls">
        <GameArt name="book" size={28} />
        <h3>迁入前 · 旧私聊</h3>
        <span className="ml-auto">只读 · 北京时间</span>
      </div>
      <form
        className="yh-controls"
        onSubmit={(event) => {
          event.preventDefault()
          change({ request: { query: word.trim() || undefined, day: day || undefined } })
        }}
      >
        <Input
          aria-label="查旧私聊"
          surface="office"
          className="min-w-32 flex-1"
          type="search"
          maxLength={128}
          placeholder="找一句话或关键词"
          value={word}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setWord(event.target.value)}
        />
        <Input
          type="date"
          aria-label="按北京时间查日期"
          surface="office"
          className="w-36"
          value={day}
          onChange={(event) => setDay(event.target.value)}
        />
        <Button type="submit" variant="ghost" surface="office-search" disabled={!result}>
          <GameArt name="search" size={20} />
          查找
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={reset}>
          看最近
        </Button>
      </form>
      {result?.status === 'ok' ? (
        <Page page={result} read={read} name={name} view={view} change={change} />
      ) : (
        <div className="ga-scroll flex items-center gap-2 p-4 text-sm" role="status">
          <GameArt name="cubeMail" size={58} />
          <span className="flex-1">{result ? pageText[result.status] : '正在翻旧信…'}</span>
          {result && (
            <Button size="xs" variant="outline" onClick={reset}>
              重新查看
            </Button>
          )}
        </div>
      )}
    </section>
  )
}
