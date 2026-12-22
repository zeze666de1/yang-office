// The host keeps only bounded, version-authorized documents in memory. The trusted
// knowledge module still resolves roots and performs every search in the reader process.
type Exact = {
  vaultId: string
  privacy: string
  noteIds?: string[]
  methodVersions?: Record<string, string>
}
type Entry = { data: unknown; timer: ReturnType<typeof setTimeout> }
const entries = new Map<string, Entry>()

export function publicationKey(root: string, sources: Exact[]) {
  if (!sources.length || sources.some((s) => !s.methodVersions || !s.noteIds?.length)) {
    return undefined
  }
  return JSON.stringify([
    root,
    sources.map(({ vaultId, privacy, noteIds, methodVersions }) => [
      vaultId,
      privacy,
      noteIds,
      methodVersions
    ])
  ])
}
export function cachedPublication(key: string | undefined) {
  return key ? entries.get(key)?.data : undefined
}
export function rememberPublication(key: string | undefined, data: unknown) {
  if (!key || !data) {
    return
  }
  function forget(id: string) {
    clearTimeout(entries.get(id)?.timer)
    entries.delete(id)
  }
  forget(key)
  if (entries.size >= 4) {
    forget(entries.keys().next().value!)
  }
  const timer = setTimeout(() => forget(key), 120000)
  timer.unref()
  entries.set(key, { data, timer })
}

export const publicationReader = `
const path=require('node:path')
let fresh
function identity(file){
  try{
    const s=fs.statSync(file,{bigint:true})
    return [fs.realpathSync(file),s.ino,s.size,s.mtimeNs,s.ctimeNs].map(String)
  }catch(e){if(e.code==='ENOENT')return null;throw e}
}
async function stamp(api,paths){
  const {config,configHash,registryHash}=await api.loadFederatedConfig({workspaceRoot:root})
  const dir=path.resolve(root,config.runtime_dir)
  const current=identity(path.join(dir,'current.json'))
  const files=paths.map(identity)
  if(!current||!configHash||!registryHash||files.some(f=>!f))return null
  return JSON.stringify([configHash,registryHash,current,identity(path.join(dir,'view-current.json')),files,
    config.vaults.map(v=>identity(path.resolve(root,v.root)))])
}
async function publication(api){
  if(!cacheable||!api.loadFederatedConfig)return api.readFederatedIndex({workspaceRoot:root,indexOnly:true})
  if(previous&&previous.stamp===await stamp(api,previous.paths))return previous
  const before=await stamp(api,[])
  const pub=await api.readFederatedIndex({workspaceRoot:root,indexOnly:true})
  if(!before||!pub.target||!pub.generation_id||!pub.runtimeDir)return pub
  const paths=[pub.target,path.join(pub.runtimeDir,'generations',pub.generation_id,path.basename(pub.target))]
  const tag=await stamp(api,paths)
  if(before!==await stamp(api,[]))throw new Error('Publication changed')
  if(!tag)return pub
  const grants=methods?.sources??[{vaultId,privacy,noteIds,methodVersions}]
  const documents=pub.index.documents.filter(d=>d.source_online===true&&d.coverage_status!=='stale_offline'&&
    reusable(d)&&(d.privacy==='public'||(d.privacy==='internal'&&['internal','restricted','strict'].includes(pub.index.privacy_default)))&&
    grants.some(s=>s.vaultId===d.vault_id&&s.noteIds.includes(d.note_id)&&s.methodVersions[d.note_id]===d.content_hash&&
      (d.privacy==='public'||s.privacy==='internal')))
  const subset={paths,stamp:tag,index:{privacy_default:pub.index.privacy_default,documents}}
  if(Buffer.byteLength(JSON.stringify(subset))<=512*1024)fresh=subset
  return pub
}
`
