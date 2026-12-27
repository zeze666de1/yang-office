import { useEffect, useRef, useState } from 'react'
import { recomputeOn } from '@/lib/recompute-on'
import { badgeName } from '../company/badges'
import type { Growth } from '../growth/profile'
import { costumeFor } from '../growth/wardrobe'
import { useOfficeAssetSnapshot, type AssetPart, type AssetPreview } from '../assets'
import { lifeScope, readCostume, useLifePreferences } from '../life/preferences'
import { canAdopt, previewFavorite, stillWearing, wearPreviews } from './favorite'
import { slots, type LookSlot } from './catalogue'
import {
  draftOf,
  readLook,
  rememberLook,
  restoreLook,
  sameDraft,
  saveLook,
  type LookDraft
} from './looks'
import type { Motion } from './rig'

async function runAssetChange(run: () => Promise<void>, report: (message: string) => void) {
  try {
    await run()
  } catch (error) {
    report(error instanceof Error ? error.message : '这件暂时无法使用。')
  }
}

export function useFitting(card: Growth) {
  const prefs = useLifePreferences()
  const { library: assets, revision } = useOfficeAssetSnapshot()
  const saved = costumeFor(prefs, card.id)
  const [base, setBase] = useState(() => readLook(card.id))
  const [draft, setDraft] = useState<LookDraft>(base)
  const [slot, setSlot] = useState<LookSlot | 'set'>('hair')
  const [motion, setMotion] = useState<Motion>('idle')
  const [direction, setDirection] = useState(1)
  const [message, setMessage] = useState('')
  const [trial, setTrial] = useState<{
    previews: AssetPreview[]
    label: string
    before?: LookDraft
  }>()
  const pending = trial?.previews
  const [busy, setBusy] = useState(false)
  const pendingRef = useRef<AssetPreview[] | undefined>(undefined)
  const fittingSession = useRef(0)
  const current = recomputeOn([prefs], () => readLook(card.id))
  const changed = !sameDraft(base, draft)
  const stale = base.version !== current.version
  const active = slot === 'set' ? 'coat' : slot
  const { target, adopted, canWear, changeTarget } = recomputeOn([assets, revision], () => {
    const target = { botId: card.id, part: active }
    const adopted = assets?.frame(target)
    const canWear = pending && assets && pending.every((entry) => canAdopt(assets, entry))
    function changeTarget(key: LookSlot) {
      return {
        kind: 'appearance' as const,
        botId: card.id,
        part: key,
        id: card.id,
        departmentId: card.departmentId ?? undefined,
        label: `${card.name}的${slots[key]}`,
        version: base.version,
        kindId:
          assets?.frame({ botId: card.id, part: key })?.ref.partId ?? base.parts[key] ?? 'original'
      }
    }
    return { target, adopted, canWear, changeTarget }
  })
  const trialStatus = canWear && trial ? `正在试穿${trial.label}，离开后取消试穿。` : ''

  // Another window can revoke a loan while the fitting room is still open.
  useEffect(() => {
    if (!busy && pending && !canWear && pendingRef.current === pending) {
      for (const entry of pending) {
        assets?.cancel(entry)
      }
      pendingRef.current = undefined
      setTrial(undefined)
      if (trial?.before) {
        setDraft(trial.before)
      }
      setMessage('这件已不能继续试穿，原穿搭已保留。')
    }
  }, [assets, busy, canWear, pending, trial])

  useEffect(
    () => () => {
      fittingSession.current++
      for (const entry of pendingRef.current ?? []) {
        assets?.cancel(entry)
      }
    },
    [assets]
  )
  function cancelPart() {
    fittingSession.current++
    for (const entry of pendingRef.current ?? []) {
      assets?.cancel(entry)
    }
    if (trial?.before) {
      setDraft(trial.before)
    }
    pendingRef.current = undefined
    setTrial(undefined)
  }
  function selectSlot(next: LookSlot | 'set') {
    if (!busy && next !== slot) {
      cancelPart()
      setMessage('')
      setSlot(next)
    }
  }
  function reset(value?: ReturnType<typeof readLook>) {
    const next = value ?? readLook(card.id)
    cancelPart()
    setBase(next)
    setDraft(next)
    setMessage('')
  }
  function tryDraft(value: LookDraft) {
    setMessage('')
    cancelPart()
    setDraft(value)
  }
  function choose(key: LookSlot, id: string) {
    if (adopted?.state === 'adopted') {
      setMessage(`现在穿着导入的${slots[key]}，先撤回新件再换。`)
      return
    }
    const parts = { ...draft.parts }
    if (id === 'original') {
      delete parts[key]
    } else {
      parts[key] = id
    }
    tryDraft({ ...draft, parts })
    if (key === 'face' || key === 'visage') {
      setMotion('idle')
    }
  }
  function commit(undo: boolean) {
    const next = undo ? restoreLook(card.id, base.version) : saveLook(card.id, draft, base.version)
    if (next) {
      reset(next)
      setMessage(undo ? '已撤回上一次换装' : '已换好，其他同事不变')
    } else {
      setMessage('穿搭刚刚变了，先取回最新样子。')
    }
  }
  async function withAssets(run: () => Promise<void>) {
    if (busy || !assets || !lifeScope(assets.companyId) || stale) {
      return
    }
    setBusy(true)
    await runAssetChange(run, setMessage).finally(() => setBusy(false))
  }
  function fit(item: AssetPart) {
    if (!assets || busy || stale || !lifeScope(assets.companyId)) {
      return
    }
    cancelPart()
    try {
      const attempt = [
        assets.preview(target, item, {
          originalId: changeTarget(active).kindId,
          originalVersion: current.version
        })
      ]
      setTrial({ previews: attempt, label: item.label })
      pendingRef.current = attempt
      setMessage('')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '没能穿上这件。')
    }
  }
  function remember() {
    if (!assets) {
      return
    }
    const session = fittingSession.current
    void withAssets(async () => {
      await assets.ready()
      if (session !== fittingSession.current) {
        return
      }
      setMessage(
        rememberLook(card.id, draft, assets, base.version)
          ? '已记下这套搭配'
          : '未能记下常穿，请先核对当前穿搭。'
      )
    })
  }
  function recall() {
    const favorite = saved?.favorite
    if (!favorite) {
      return
    }
    if (!favorite.bindings) {
      tryDraft(draftOf(favorite))
      return
    }
    if (!assets) {
      return
    }
    const session = fittingSession.current
    void withAssets(async () => {
      await assets.ready()
      if (session !== fittingSession.current || !lifeScope(assets.companyId)) {
        return
      }
      if (JSON.stringify(favorite) !== JSON.stringify(readCostume(card.id)?.favorite)) {
        setMessage('常穿已更新，请重新试穿。')
        return
      }
      const previews = previewFavorite(assets, card.id, favorite.bindings!, base.version)
      setMessage('')
      setDraft(draftOf(favorite))
      if (previews.length) {
        pendingRef.current = previews
        setTrial({ previews, label: '常穿搭配', before: draft })
      }
    })
  }
  function confirmParts() {
    if (!assets || !pending) {
      return
    }
    const session = fittingSession.current
    const favorite = trial?.before ? saved?.favorite : undefined
    const valid = () =>
      session === fittingSession.current &&
      !!lifeScope(assets.companyId) &&
      base.version === readLook(card.id).version &&
      (!favorite ||
        (JSON.stringify(favorite) === JSON.stringify(readCostume(card.id)?.favorite) &&
          !!favorite.bindings &&
          stillWearing(assets, card.id, favorite.bindings)))
    void withAssets(async () => {
      try {
        await wearPreviews(
          assets,
          pending,
          valid,
          () => !favorite || !changed || !!saveLook(card.id, draft, base.version)
        )
        pendingRef.current = undefined
        setTrial(undefined)
        if (favorite) {
          const next = readLook(card.id)
          setBase(next)
          setDraft(next)
        }
        setMessage(favorite ? '已换上这套常穿。' : `已给${badgeName(card)}换上新件`)
      } catch (error) {
        if (session === fittingSession.current) {
          cancelPart()
        }
        throw error
      }
    })
  }
  const problem = prefs.problem || (stale ? '同事刚换了穿搭，先取回最新造型再试。' : '')
  return {
    prefs,
    assets,
    saved,
    draft,
    slot,
    motion,
    setMotion,
    direction,
    setDirection,
    message,
    setMessage,
    trial,
    pending,
    busy,
    changed,
    stale,
    active,
    current,
    target,
    adopted,
    canWear,
    trialStatus,
    changeTarget,
    selectSlot,
    cancelPart,
    reset,
    tryDraft,
    choose,
    commit,
    remember,
    recall,
    confirmParts,
    problem,
    fittingSession,
    withAssets,
    fit
  }
}
