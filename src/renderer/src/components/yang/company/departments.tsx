import { useState } from 'react'
import { ArrowLeft, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import {
  changeDepartment,
  examples,
  type Department
} from '../../../../../shared/yang-company/directory'
import { commitDirectory } from './directory-store'
import { Field, Problem, box, explain, heading, hint, row } from './elements'
import type { Company } from './roster'

export function DepartmentEditor({ company, close }: { company: Company; close: () => void }) {
  const [dep, setDep] = useState<Department>({ id: '', name: '' })
  const [error, setError] = useState<string | null>(null)
  const { directory, people } = company
  function apply(remove = false) {
    try {
      const template = examples.find(
        ([id, name]) => dep.name.trim() === name && !directory.departments.some((d) => d.id === id)
      )
      const next = changeDepartment(
        directory,
        { ...dep, id: dep.id || template?.[0] || createNonSecureContextUuid() },
        remove
      )
      commitDirectory(directory, next)
      setDep({ id: '', name: '' })
      setError(null)
    } catch (err) {
      setError(explain(err))
    }
  }
  const occupied = dep.id && people.some((p) => p.profile.departmentId === dep.id)
  return (
    <section className={box}>
      <div className={row}>
        <Button variant="ghost" size="sm" onClick={close}>
          <ArrowLeft /> 名册
        </Button>
        <h3 className={heading}>调整部门</h3>
      </div>
      <div className={row}>
        {directory.departments.map((d) => (
          <Button
            size="sm"
            className="max-w-full"
            variant={dep.id === d.id ? 'secondary' : 'outline'}
            key={d.id}
            onClick={() => {
              setDep(d)
              setError(null)
            }}
          >
            <span className="truncate">{d.name}</span> ·{' '}
            {people.filter((p) => p.profile.departmentId === d.id).length}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={() => setDep({ id: '', name: '' })}>
          <Plus /> 新部门
        </Button>
      </div>
      <Field label={dep.id ? '修改部门名称' : '新增部门名称'}>
        <Input
          value={dep.name}
          maxLength={48}
          onChange={(e) => setDep({ ...dep, name: e.target.value })}
        />
      </Field>
      <div className={row}>
        <Button size="sm" disabled={!dep.name.trim()} onClick={() => apply()}>
          {dep.id ? '保存更名' : '增加部门'}
        </Button>
        {dep.id && (
          <Button
            size="sm"
            variant="outline"
            disabled={!!occupied || company.state !== 'ready'}
            onClick={() => apply(true)}
          >
            撤销空部门
          </Button>
        )}
      </div>
      {occupied && <p className={hint}>如需撤销，请先在工牌中调出本部门员工。</p>}
      <Problem message={error} />
    </section>
  )
}
