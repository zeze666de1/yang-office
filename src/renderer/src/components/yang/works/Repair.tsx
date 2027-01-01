import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { Field, heading, hint } from '../company/elements'
import { canBuild, currentRepairProof, latestRepair } from './dispatch'
import type { WorkOrder } from './model'
import { requireCurrent } from './orders'
import { buildLabel, runningBuild, screenLabel, type Build } from './runtime'
import {
  candidateTrial,
  installedProof,
  observeCandidate,
  proofLabel,
  repairProofs,
  repairUpdates,
  selectRepairProof,
  type Proof
} from './repair-proof'
import { repairScope, sourceOnly } from './repair-scope'
import { reviseWork } from './store'

type Props = {
  order: WorkOrder
  files: Delivery[]
  unavailable: boolean
  run: (operation: (signal: AbortSignal) => Promise<void>) => Promise<void>
  refresh: (signal: AbortSignal) => Promise<WorkOrder>
}

export function RepairObservations({ order }: { order: Pick<WorkOrder, 'repairObservations'> }) {
  return order.repairObservations?.map((entry) => (
    <div key={entry.at} className={hint}>
      <p>
        候选试用 · 交件 {entry.version} · 实测 {entry.running.version} ·{' '}
        {entry.reproduced ? '现象仍在' : '本次未复现'}
      </p>
      <p className="whitespace-pre-wrap">{entry.note}</p>
      <details className="[overflow-wrap:anywhere]">
        <summary>查看本次试用依据</summary>
        <p>工程回合 · {entry.operationId}</p>
        <p>原留版 · {entry.deliveryId}</p>
        <p>SHA-256 · {entry.sha256}</p>
      </details>
    </div>
  ))
}

export function Repair({ order, files, unavailable, run, refresh }: Props) {
  const [current, display] = useState<Build>()
  const [choices, choose] = useState<Proof[]>([])
  const [draft, write] = useState<{ note: string; id?: string; version?: string }>()
  const { installation, reportedBuild, repairEvidence } = order
  const installed = installation?.kind === 'repair' && installation.revision === order.revision
  const valid = currentRepairProof(order)
  const matches = valid && !!repairEvidence && installedProof(repairEvidence, current)
  const trial = candidateTrial(order, current)
  const note =
    draft && draft.id === repairEvidence?.deliveryId && draft.version === current?.version
      ? draft.note
      : ''
  const lastTest = order.repairTests?.at(-1)
  const recordedPass =
    lastTest?.passed &&
    lastTest.deliveryId === repairEvidence?.deliveryId &&
    lastTest.at === order.checked?.at &&
    lastTest.note === order.checked?.note
  useEffect(() => {
    let active = true
    void runningBuild().then((build) => {
      if (active) {
        display(build)
      }
    })
    return () => {
      active = false
    }
  }, [])

  async function inspect(
    signal: AbortSignal,
    outcome?: boolean | 'seen' | 'notSeen',
    chosen?: Proof
  ) {
    choose([])
    const latest = await refresh(signal)
    const proofs = await repairProofs(latest, files)
    if (proofs.length > 1 && !chosen && outcome === undefined) {
      requireCurrent(latest, signal)
      choose(proofs)
      return
    }
    const proof = selectRepairProof(proofs, chosen)
    const build = await runningBuild()
    requireCurrent(latest, signal)
    display(build)
    if (typeof outcome === 'string') {
      reviseWork(latest, observeCandidate(latest, trial, proof, build, note, outcome === 'seen'))
      write(undefined)
      return
    }
    const same =
      latest.repairEvidence?.operationId === proof.operationId &&
      latest.installation?.deliveryId === proof.deliveryId
    const live = installedProof(proof, build)
    if (outcome !== undefined) {
      const passed = outcome
      if (!same || !live || !build || !installed || !note.trim()) {
        throw new Error('运行环境或修复件已变化，原复试记录不动。')
      }
      const check = { at: Date.now(), note: note.trim() }
      reviseWork(latest, {
        checked: passed ? check : undefined,
        status: passed ? 'complete' : 'testing',
        repairTests: [
          ...(latest.repairTests ?? []),
          {
            ...check,
            passed,
            running: build,
            deliveryId: proof.deliveryId
          }
        ]
      })
      write(undefined)
      return
    }
    if (installed && same && live) {
      return
    }
    reviseWork(latest, repairUpdates(latest, proof, build))
  }

  return (
    <section aria-label="软件报修" className="space-y-2 border-t pt-2">
      <h4 className={heading}>软件报修 · 回原入口复试</h4>
      <div className={hint}>
        <p>报修版本 · {buildLabel(reportedBuild)}</p>
        {order.reportedScreen && <p>报修窗口 · {screenLabel(order.reportedScreen)}</p>}
        <p>
          工程交件 ·{' '}
          {repairEvidence
            ? proofLabel(repairEvidence)
            : order.posted
              ? '本单尚无已核实的修复留版'
              : '尚未交办'}
        </p>
        <p>当前运行 · {buildLabel(current)}</p>
        {repairScope(order) === 'candidate' && (
          <p>仅限副本修复与候选复试，未授权安装、发布或正式施工。</p>
        )}
        {sourceOnly(order) && (
          <p>
            本版只核对指定副本的源码修订和独立复验记录，不含发布或安装许可。另有正式交件时，请在原单「再补一句」写明新依据，存为下一版重新交办。
          </p>
        )}
      </div>
      {repairEvidence && (
        <div className="space-y-1 text-xs">
          <p>复现 · {repairEvidence.reproduction}</p>
          <p>修复依据 · {repairEvidence.change}</p>
          <p>恢复办法 · {repairEvidence.rollback}</p>
          <p>原路径复试 · {repairEvidence.test}</p>
          {repairEvidence.result && <p>工程复测记录 · {repairEvidence.result}</p>}
          <details className={hint}>
            <summary>核对修复来源</summary>
            <p>原回合 · {repairEvidence.operationId}</p>
            <p>原留版 · {repairEvidence.deliveryId}</p>
            {repairEvidence.sha256 && <p>SHA-256 · {repairEvidence.sha256}</p>}
          </details>
          <p className={hint}>
            {!valid
              ? '原交件或批复已有变化。上面是此前的记录，请先核对最新原件。'
              : trial
                ? '回到报修现场试一次，记下看到的情况。候选试用不计入正式验收。'
                : matches && installed
                  ? '本单交件与当前运行的版本号一致。安装情况请查发布记录。刚换过程序时，请重启后再复试。'
                  : '尚未核到本单修复版本在运行。其他版本是否含这项修复，需有对应工程交件。'}
          </p>
        </div>
      )}
      {order.posted && (
        <Button
          size="xs"
          variant="outline"
          disabled={unavailable || !canBuild(order)}
          onClick={() => void run((signal) => inspect(signal))}
        >
          核对工程留版和运行包
        </Button>
      )}
      {choices.length > 1 && choices[0].operationId === latestRepair(order)?.operationId && (
        <section aria-label="选择源码留版" className="space-y-2 text-xs">
          <p>本回合有多份源码记录，请按内容选一份核对。选择不会安装或登记复试。</p>
          {choices.map((proof) => {
            const name = files.find((f) => f.id === proof.deliveryId)?.filename
            return (
              <div key={proof.deliveryId} className="space-y-1 border-l pl-2">
                <p>
                  {name} · 留版 {proof.deliveryId.slice(-8)} ·{' '}
                  {proof.result ? '含工程复测记录' : '未附工程复测记录'}
                </p>
                <details>
                  <summary>看修订和复测依据</summary>
                  <p>{proof.change}</p>
                  {proof.result && <p>{proof.result}</p>}
                  <p>SHA-256 · {proof.sha256}</p>
                </details>
                <Button
                  size="xs"
                  variant="outline"
                  disabled={unavailable || !name}
                  aria-label={`核对这份源码 · ${name} · ${proof.deliveryId.slice(-8)}`}
                  onClick={() => void run((signal) => inspect(signal, undefined, proof))}
                >
                  核对这份源码
                </Button>
              </div>
            )
          })}
        </section>
      )}
      {!!order.repairHistory?.length && (
        <details className={hint}>
          <summary>历次修复和恢复办法 · {order.repairHistory.length} 份</summary>
          {order.repairHistory.map((old) => (
            <div className="space-y-1 py-1" key={`${old.evidence.deliveryId}/${old.at}`}>
              <p>
                {proofLabel(old.evidence)} · {old.evidence.change}
              </p>
              <p>恢复办法 · {old.evidence.rollback}</p>
              <p>复测 · {old.evidence.result ?? old.evidence.test}</p>
              {old.checked && <p>现场记录 · {old.checked.note}</p>}
              <p>留版 · {old.evidence.deliveryId}</p>
            </div>
          ))}
        </details>
      )}
      <RepairObservations order={order} />
      {order.repairTests?.map((test) => (
        <p key={test.at} className={hint}>
          原路径复试 · {buildLabel(test.running)} · {test.passed ? '通过' : '未通过'} · {test.note}
        </p>
      ))}
      {(trial || (installed && matches && (!order.checked || recordedPass))) && (
        <>
          {order.checked && (
            <p className={hint}>上次复试只验证了当时的程序。同版号换包后，可在这里追加复试结果。</p>
          )}
          <Field label={trial ? '候选试用观察' : '原路径复试结果'}>
            <Textarea
              rows={2}
              value={note}
              onChange={(e) =>
                write({
                  note: e.target.value,
                  id: repairEvidence?.deliveryId,
                  version: current?.version
                })
              }
              maxLength={1000}
              placeholder="谁在原入口做了什么，原问题是否仍能复现"
            />
          </Field>
          <Button
            size="xs"
            disabled={unavailable || !note.trim() || !canBuild(order)}
            onClick={() => void run((signal) => inspect(signal, trial ? 'notSeen' : true))}
          >
            {trial ? '记录本次未复现' : '登记本版复试通过'}
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={unavailable || !note.trim() || !canBuild(order)}
            onClick={() => void run((signal) => inspect(signal, trial ? 'seen' : false))}
          >
            {trial ? '记录现象仍在' : '复试未通过，保留现象'}
          </Button>
        </>
      )}
    </section>
  )
}
