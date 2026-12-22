import { useState } from 'react'
import { discoveryText } from '../../../../../shared/yang-discovery'
import { GameArt } from '../illustration'
import GrowthPortrait from '../growth/Portrait'
import { shortTime, type Cube } from './navigation'
import type { Card } from './feed'
import { Edition } from './Mailbox'
import { Key } from './Keys'

export function Story({ card, cube, peers }: { card: Card; cube: Cube; peers: readonly string[] }) {
  const { chat, go, growth } = cube
  const { person, room, station, version } = card
  const author = person ? growth.get(person) : undefined
  const [expanded, toggle] = useState(false)
  return (
    <article className="space-y-1.5 rounded-lg border border-input bg-card p-2 text-sm">
      <div className="flex items-center gap-2">
        {author && !station ? (
          <GrowthPortrait person={author} growth={author} className="size-10 shrink-0" />
        ) : (
          <GameArt name={card.icon} size={34} />
        )}
        <b className="min-w-0 flex-1 wrap-anywhere">{card.title}</b>
        <small className="text-muted-foreground" title={new Date(card.at).toLocaleString('zh-CN')}>
          {shortTime(card.at)}
        </small>
      </div>
      {version ? (
        <Edition cube={cube} row={version} large />
      ) : (
        <>
          {card.note && <p className="text-xs wrap-anywhere text-muted-foreground">{card.note}</p>}
          {card.detail && (
            <div className="ga-scroll p-3">
              <p
                className={
                  expanded
                    ? 'whitespace-pre-wrap wrap-anywhere'
                    : 'line-clamp-3 whitespace-pre-wrap wrap-anywhere'
                }
              >
                {card.kind === 'report' ? discoveryText(card.detail) : card.detail}
              </p>
              <button
                type="button"
                className="ga-press mt-1 text-xs font-semibold underline"
                aria-expanded={expanded}
                onClick={() => toggle(!expanded)}
              >
                {expanded ? '折好' : '展开原文'}
              </button>
            </div>
          )}
          {card.sample && expanded && (
            <section className="space-y-1 text-xs">
              <b>
                {peers.some((id) => id !== person)
                  ? '请谁试试？点名字单聊'
                  : '还没有其他在岗同事可试用'}
              </b>
              <div className="flex flex-wrap gap-1">
                {peers
                  .filter((id) => id !== person)
                  .map((id) => (
                    <Key key={id} icon="call" onClick={() => chat({ kind: 'dm', id })}>
                      {cube.names.get(id)}
                    </Key>
                  ))}
              </div>
            </section>
          )}
          <div className="flex flex-wrap gap-1">
            {author && (
              <Key icon="people" onClick={() => go('growth', { personId: author.id })}>
                翻工牌
              </Key>
            )}
            {room && (
              <Key icon="chat" onClick={() => chat({ kind: 'room', id: room })}>
                回原话题
              </Key>
            )}
            {station && (
              <Key
                icon="gear"
                className="ml-auto"
                onClick={() =>
                  go(station, { personId: author?.id, projectId: room, itemId: card.itemId })
                }
              >
                {station === 'discovery'
                  ? '去捡宝台'
                  : station === 'gear'
                    ? '去装备间'
                    : '去接线间'}
              </Key>
            )}
          </div>
        </>
      )}
    </article>
  )
}
