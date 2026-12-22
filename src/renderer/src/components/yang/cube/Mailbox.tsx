import { useState } from 'react'
import { PaperNotice } from '../workshop/PaperNotice'
import { usePaperIndicator } from '../workshop/paper-alert'
import { toast } from 'sonner'
import { formatBytesOneDecimal } from '../../../../../shared/text/format-bytes'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { DeliveryVersion } from '../DeliveryVersion'
import { useBuilding } from '../building/preferences'
import { imageFile, usePicture } from '../building/use-picture'
import { OfficeAnswers } from '../chat/inbox'
import { updateDesk, type OfficeRequest } from '../chat/inbox-store'
import { GameArt } from '../illustration'
import { GroupQuestion } from './FollowUp'
import { ItemLetters } from './ItemLetters'
import { Hint, Key } from './Keys'
import { labelFor, shortTime, type Cube } from './navigation'

function Letter({
  request,
  cube,
  selected
}: {
  request: OfficeRequest
  cube: Cube
  selected: boolean
}) {
  const room = request.threadId ?? request.groupId
  const name = room ? labelFor({ kind: 'room', id: room }, cube) : '本人单聊'
  const busy = cube.inbox.pending.has(request.id)
  return selected ? (
    <div className="space-y-1">
      <p className="flex items-center gap-1 px-1 text-xs">
        <GameArt name={busy ? 'clock' : 'mail'} size={24} />
        <b className="min-w-0 flex-1 truncate">{name ?? '原会话'}</b>
        {busy && <span role="status">已提交，等原会话确认</span>}
      </p>
      <OfficeAnswers
        requestId={request.id}
        onPerson={(id) => cube.chat({ kind: 'dm', id })}
        onProject={(id) => cube.chat({ kind: 'room', id })}
      />
    </div>
  ) : (
    <button
      type="button"
      className="ga-scroll ga-press flex w-full items-center gap-2 p-3 text-left"
      onClick={() => cube.open({ page: 'letters', answer: request.id })}
    >
      <GameArt name={busy ? 'clock' : request.kind === 'approval' ? 'audit' : 'answer'} size={36} />
      <span className="min-w-0 flex-1">
        <b className="block truncate">
          {request.name} · {busy ? '已提交' : request.kind === 'approval' ? '请你确认' : '等你回答'}
        </b>
        <span className="block truncate text-xs text-muted-foreground">{name ?? '原会话'}</span>
      </span>
      <span className="text-xs font-semibold">看原文</span>
    </button>
  )
}

export function Edition({
  cube,
  row,
  large = false
}: {
  cube: Cube
  row: Delivery
  large?: boolean
}) {
  const { opened, seen } = useBuilding()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState('')
  const picture = usePicture(row)
  const isImage = imageFile.test(row.filename)
  const fresh = row.recorded > seen && !opened.includes(row.id)
  const adopted = row.adopted != null
  const change = async (adopt: boolean) => {
    if (busy) {
      return
    }
    setBusy(true)
    setError('')
    setResult('')
    try {
      const records = await updateDesk(
        adopt ? { action: 'adopt', id: row.id, value: !adopted } : { action: 'reveal', id: row.id }
      )
      if (adopt) {
        const saved = records.find((r) => r.id === row.id)
        if (!saved || (saved.adopted != null) === adopted) {
          setError('采用状态没变，请在成品柜核对。')
        } else {
          const message = adopted ? '已撤销这一版的采用' : '这一版挂上纪念墙了'
          setResult(message)
          toast.success(message)
        }
      } else {
        setResult('已请求定位这一版')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '取件没成功，请到成品柜核对。')
    }
    setBusy(false)
  }
  const origin = labelFor({ kind: 'room', id: row.room }, cube)
  return (
    <article
      className="rounded-xl border border-input bg-card p-2 text-sm"
      data-cube-edition={row.id}
    >
      <button
        type="button"
        onClick={() => cube.go('gallery', { itemId: row.id, projectId: row.room })}
        className="ga-press flex w-full flex-wrap items-center gap-2 text-left"
        title={`看这一版 · ${row.filename}`}
      >
        {picture?.url ? (
          <img
            src={picture.url}
            alt={row.filename}
            loading="lazy"
            className={
              large
                ? 'h-36 w-full rounded-lg bg-muted object-contain'
                : 'size-14 rounded-lg object-contain'
            }
          />
        ) : (
          <GameArt name={picture?.problem ? 'cubeError' : isImage ? 'image' : 'file'} size={44} />
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1">
            {fresh && (
              <b className="rounded-md bg-(--yang-gold) px-1 text-xs text-(--yang-ink)">未读</b>
            )}
            <b className="min-w-0 flex-1 truncate">{row.filename}</b>
            {adopted && <GameArt name="star" title="已采用" size={22} />}
          </span>
          <DeliveryVersion row={row} rows={cube.inbox.deliveries} />
          <span className="block truncate text-xs text-muted-foreground">
            {row.author} · {shortTime(row.recorded)} · {formatBytesOneDecimal(row.bytes)}
          </span>
          {origin && <span className="block truncate text-xs text-muted-foreground">{origin}</span>}
          {picture?.problem && <span className="text-xs">{picture.problem}</span>}
        </span>
      </button>
      <div className="mt-1 flex flex-wrap items-center gap-0.5">
        <Key icon="file" size={19} onClick={() => void change(false)} disabled={busy}>
          取件
        </Key>
        {origin && (
          <Key icon="chat" size={19} onClick={() => cube.chat({ kind: 'room', id: row.room })}>
            回原话题
          </Key>
        )}
        <Key
          icon={adopted ? 'back' : 'check'}
          size={19}
          className="ml-auto"
          disabled={busy}
          onClick={() => void change(true)}
        >
          {adopted ? '撤销采用' : '实际用上了'}
        </Key>
      </div>
      {busy && (
        <p role="status" className="text-xs">
          正在核对这一版…
        </p>
      )}
      {error && (
        <p role="alert" className="flex items-center gap-1 text-xs wrap-anywhere text-destructive">
          <GameArt name="cubeError" size={24} />
          {error}
        </p>
      )}
      {result && (
        <p role="status" className="flex items-center gap-1 text-xs">
          <GameArt name="cubeOk" size={24} />
          {result}
        </p>
      )}
    </article>
  )
}

export function Mailbox({ cube, answer }: { cube: Cube; answer?: string }) {
  const {
    inbox: { requests, deliveries, deskLoaded, issues },
    waiting,
    open,
    go,
    chat
  } = cube
  const paper = usePaperIndicator()
  const paperRoom = paper?.room
  const rows = answer ? requests.filter((r) => r.id === answer) : requests
  const questions = answer ? cube.questions.filter((q) => q.id === answer) : cube.questions
  const total = requests.length + waiting.length + cube.questions.length
  return (
    <div className="space-y-2 text-sm">
      <div className="flex min-h-8 items-center justify-between">
        <b>等你回话 · {requests.length + cube.questions.length}</b>
        {answer && (
          <Key icon="mail" onClick={() => open({ page: 'letters' })}>
            看全部来信
          </Key>
        )}
      </div>
      {rows.map((r) => (
        <Letter request={r} key={r.id} cube={cube} selected={rows.length === 1} />
      ))}
      {questions.length > 0 && (
        <section className="space-y-2" aria-label="群里问你">
          <h3 className="font-semibold">群里问你 · {questions.length}</h3>
          {questions.map((item) => (
            <GroupQuestion key={item.id} item={item} cube={cube} />
          ))}
        </section>
      )}
      {answer && !rows.length && !questions.length && (
        <Hint icon="cubeOk" title="这封信已离开待答栏">
          {total ? (
            <Key icon="mail" onClick={() => open({ page: 'letters' })}>
              查看其他来信和事项
            </Key>
          ) : (
            <Key icon="chat" onClick={() => open({ page: 'recent' })}>
              看看群里怎么说
            </Key>
          )}
        </Hint>
      )}
      {!answer && waiting.length > 0 && (
        <section className="space-y-2" aria-label="岗位事项">
          <h3 className="font-semibold">岗位事项 · {waiting.length} 位同事</h3>
          {questions.length > 0 && (
            <p className="text-xs text-muted-foreground">
              同一件事在群里答过了，就等同事更新进度。
            </p>
          )}
          <ItemLetters people={waiting} />
        </section>
      )}
      {issues.map((msg) => (
        <div
          role="status"
          key={msg}
          className="flex items-center gap-2 rounded-lg border p-2 text-xs wrap-anywhere"
        >
          <GameArt name="cubeError" size={32} />
          {msg}
        </div>
      ))}
      {!answer && paper && (
        <PaperNotice
          reportAt={paper.at}
          onDiscovery={() => go('discovery', { projectId: paper.room })}
          onRoom={paperRoom ? () => chat({ kind: 'room', id: paperRoom }) : undefined}
        />
      )}
      {!answer && !total && !issues.length && !paper && (
        <Hint icon="cubeOk" title="暂时没人等你拍板">
          <Key icon="chat" onClick={() => open({ page: 'recent' })}>
            看看群里
          </Key>
          <Key icon="coffee" onClick={() => go('life')}>
            去茶水间
          </Key>
        </Hint>
      )}
      <div className="flex items-center justify-between border-t pt-1">
        <b>新鲜出炉</b>
        <Key icon="bag" onClick={() => go('delivery')}>
          去成品柜
        </Key>
      </div>
      {deliveries.slice(0, 6).map((row) => (
        <Edition cube={cube} row={row} key={row.id} />
      ))}
      {!deliveries.length && (
        <Hint
          icon="file"
          title={deskLoaded ? '还没收到成品' : issues.length ? '柜子暂时打不开' : '正在打开成品柜…'}
        >
          {deskLoaded && '群里交回的成品会按版本放在这里。'}
        </Hint>
      )}
      {deliveries.length > 6 && (
        <Key icon="bag" className="w-full" onClick={() => go('delivery')}>
          看全部 {deliveries.length} 件
        </Key>
      )}
    </div>
  )
}
