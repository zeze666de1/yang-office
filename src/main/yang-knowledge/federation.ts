import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runProcess } from '@orca/process-host'
import { nodeModeEnv } from '../../shared/runtime/install-sibling-require'
import { citationExcerptLimit } from '../../shared/yang-knowledge/context'
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { Binding, SourcePort } from './policy'
import {
  publicationKey,
  publicationReader,
  cachedPublication,
  rememberPublication
} from './publication'

// A generation and its active view can each exceed 500 MB. Keep both out of Electron's heap.
const reader = `
const fs = require('node:fs')
const { moduleUrl, root, project, vaultId, privacy, query, hit, projects,noteIds,verify,methods,methodVersions,cacheable,previous } = JSON.parse(fs.readFileSync(0,'utf8'))
${publicationReader}
function current(d){
 return (!d.status||['active','accepted','current'].includes(d.status)) &&
   (!d.temporal_status||d.temporal_status==='current') &&
   d.source_online!==false && d.coverage_status!=='stale_offline' && !d.owner_only && !d.local_only
}
function reusable(d){
 return current(d) && !!d.status &&
   ['experience_pattern','long_term_memory','preference','standard_operating_procedure','method','guideline'].includes(d.type) &&
   !/owner.only|local.only|restricted|private|personal|profile|受限|隐私|个人|私人|人物|画像|客史|名单|密码|密钥|联系方式|身份证|手机号码|1[3-9][0-9]{9}|@|https?:/i.test([d.note_id,d.relative_path,d.title,d.body_text].join('/'))
}
async function run() {
  const api = await import(moduleUrl)
  const {index} = await publication(api)
  const internal = privacy==='internal' && ['internal','restricted','strict'].includes(index.privacy_default)
  if(methods){
    const matches=[]
    for(const s of methods.sources){
      const eligible=index.documents.filter(d=>d.vault_id===s.vaultId &&
        (d.privacy==='public'||(s.privacy==='internal'&&d.privacy==='internal'&&['internal','restricted','strict'].includes(index.privacy_default))) &&
        (s.noteIds?s.noteIds.includes(d.note_id):d.project===s.project) &&
        (!s.methodVersions||s.methodVersions[d.note_id]===d.content_hash) &&
        reusable(d) &&
        (s.methodVersions || /偏好|方法|规范|流程|指南|要求|验收|模板|准则|风格|标准|规则|preference|guideline|procedure/i.test(d.title)))
      for(const word of methods.terms){
        const documents=eligible.filter(d=>d.title.toLowerCase().includes(word))
        if(!documents.length)continue
        const found=api.searchDocuments({...index,documents},word,{privacyCeiling:s.privacy,limit:10})
        for(const r of found){
          const doc=documents.find(d=>d.note_id===r.note_id)
          if(!doc?.body_text||matches.some(m=>m.reference===doc.note_id&&m.sourceId===s.id)) continue
          // A pinned method can end with essential conditions. Use the same excerpt as a bookmark.
          const limit=s.noteIds&&s.methodVersions?.[doc.note_id]?${citationExcerptLimit}:300
          matches.push({sourceId:s.id,title:doc.title,reference:doc.note_id,text:doc.body_text.slice(0,limit)})
        }
      }
    }
    return matches
  }
  const documents = index.documents.filter(d=>
    (methodVersions?reusable(d)&&methodVersions[d.note_id]===d.content_hash:current(d)) &&
    (noteIds?noteIds.includes(d.note_id):projects||d.project===project) && d.vault_id===vaultId &&
    (d.privacy==='public'||(internal && d.privacy==='internal')))
  if (projects) return Array.from(new Set(documents.map(d=>d.project).filter(p=>typeof p==='string'&&p.trim()&&p.length<=256))).sort()
  if(verify){
    return verify.ids.every(id=>{
      const doc=documents.find(d=>d.note_id===id)
      if(!doc?.body_text||!verify.hashes.includes(doc.content_hash)) return false
      return api.searchDocuments({...index,documents},id,{privacyCeiling:privacy,limit:10}).some(r=>r.note_id===id)
    })
  }
  if (hit) {
    const doc = documents.find(d=>d.note_id===hit.reference && d.content_hash===hit.version)
    if (!doc) throw new Error('Changed publication')
    return doc.body_text
  }
  const results = api.searchDocuments({...index,documents},query,{privacyCeiling:privacy,limit:10})
  return results.map(r=>{
    const doc = documents.find(d=>d.note_id===r.note_id)
    return {title:r.title,reference:r.note_id,summary:r.summary.slice(0,500),version:doc.content_hash}
  })
}
run().then(value=>process.stdout.write(JSON.stringify({value,fresh}))).catch(()=>{process.exitCode=1})
`
const hits = lazyZodSchema(() =>
  z
    .array(
      z.object({
        title: z.string().min(1).max(512),
        reference: z.string().min(1).max(2048),
        summary: z.string().max(500),
        version: z.string().min(1)
      })
    )
    .max(10)
)

let pending = Promise.resolve()
export function federated(
  source: Pick<
    Extract<Binding, { kind: 'federated' }>,
    'workspaceRoot' | 'vaultId' | 'privacy' | 'project' | 'noteIds' | 'methodVersions'
  >,
  check: () => Promise<void>
): SourcePort & {
  projects(): Promise<string[]>
  verify(ids: string[], hashes: string[]): Promise<boolean>
  methods(sources: Extract<Binding, { kind: 'federated' }>[], terms: string[]): Promise<unknown>
} {
  const root = source.workspaceRoot
  const moduleUrl = pathToFileURL(join(root, 'scripts', 'lib', 'federated-vault-index.mjs')).href
  function run(params: object, key?: string) {
    const next = pending.then(async () => {
      await check()
      const { SystemRoot, TEMP, TMP, TMPDIR, HOME, USERPROFILE, LOCALAPPDATA } = process.env
      const result = await runProcess({
        program: process.execPath,
        args: ['-e', reader],
        cwd: dirname(process.execPath),
        env: { ...nodeModeEnv(), SystemRoot, TEMP, TMP, TMPDIR, HOME, USERPROFILE, LOCALAPPDATA },
        timeoutMs: 120000,
        maxOutputBytes: 2 * 1024 * 1024,
        input: JSON.stringify({
          moduleUrl,
          cacheable: Boolean(key),
          previous: cachedPublication(key),
          root,
          project: source.project,
          noteIds: source.noteIds,
          methodVersions: source.methodVersions,
          vaultId: source.vaultId,
          privacy: source.privacy,
          ...params
        })
      })
      if (result.code !== 0 || result.timedOut || result.outputTruncated) {
        throw new Error('Index unavailable')
      }
      const { value, fresh }: { value: unknown; fresh?: unknown } = JSON.parse(result.stdout)
      await check()
      rememberPublication(key, fresh)
      return value
    })
    pending = next.then(
      () => {},
      () => {}
    )
    return next
  }
  return {
    async methods(sources, terms) {
      return run({ methods: { sources, terms } }, publicationKey(root, sources))
    },
    async verify(ids, hashes) {
      return (await run({ verify: { ids, hashes } })) === true
    },
    async projects() {
      return z.array(z.string()).parse(await run({ projects: true }))
    },
    async search(query) {
      return hits.parse(await run({ query }, publicationKey(root, [source])))
    },
    async read(hit) {
      return z
        .string()
        .min(1)
        .max(256000)
        .parse(
          await run(
            { hit: { reference: hit.reference, version: hit.version } },
            publicationKey(root, [source])
          )
        )
    }
  }
}
