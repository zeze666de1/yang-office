import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Picker } from './Picker'
export type VaultOptions = {
  project: string
  privacy: 'public' | 'internal'
  noteIds?: string[]
  hubWriter?: boolean
}
export const blankVault: VaultOptions = { project: '', privacy: 'public' }
export function VaultFields({
  projects,
  options,
  change,
  load
}: {
  projects: string[]
  options: VaultOptions
  change: (v: VaultOptions) => void
  load: () => void
}) {
  const [notes, setNotes] = useState('')
  const exact = options.noteIds !== undefined
  return (
    <>
      <Picker
        label="隐私上限"
        choices={[
          { id: 'public', name: '仅公开' },
          { id: 'internal', name: '公开与内部' }
        ]}
        value={options.privacy}
        change={(v) => {
          setNotes('')
          change({ ...blankVault, privacy: v === 'internal' ? 'internal' : 'public' })
        }}
      />
      <Picker
        label="取用范围"
        choices={[
          { id: 'project', name: '按原项目' },
          { id: 'notes', name: '仅指定资料编号' }
        ]}
        value={exact ? 'notes' : 'project'}
        change={(v) => {
          setNotes('')
          change({
            privacy: options.privacy,
            project: '',
            ...(v === 'notes' ? { noteIds: [] } : {})
          })
        }}
      />
      {exact ? (
        <>
          <Input
            aria-label="资料编号"
            placeholder="资料编号，用空格或逗号分隔"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value)
              const noteIds = Array.from(new Set(e.target.value.split(/[\s,，]+/u).filter(Boolean)))
              change({ ...options, noteIds, project: noteIds[0] ?? '', hubWriter: false })
            }}
          />
          <p className="text-xs text-muted-foreground">
            只取这些编号，适用于缺少项目标签的资料。每个来源最多 128 条。
          </p>
          {options.privacy === 'internal' && (
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={Boolean(options.hubWriter)}
                onCheckedChange={(v) => change({ ...options, hubWriter: v === true })}
              />
              允许通过原工程 hub-writer 提交这些编号的已审定增量
            </label>
          )}
        </>
      ) : (
        <>
          <Button variant="outline" size="sm" onClick={load}>
            从索引读取项目列表
          </Button>
          {projects.length ? (
            <Picker
              label="原索引项目"
              value={options.project}
              choices={projects.map((id) => ({ id, name: id }))}
              change={(project) => change({ ...options, project })}
            />
          ) : (
            <Input
              placeholder="原索引中的项目标识 project"
              aria-label="原项目标识"
              value={options.project}
              onChange={(e) => change({ ...options, project: e.target.value })}
            />
          )}
        </>
      )}
    </>
  )
}
