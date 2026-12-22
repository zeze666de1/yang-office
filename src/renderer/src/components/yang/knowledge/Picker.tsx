import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem
} from '@/components/ui/select'
import type { Choice } from '../../../../../shared/yang-knowledge'
export function Picker({
  label,
  value,
  choices,
  change
}: {
  label: string
  value: string
  choices: Choice[]
  change: (v: string) => void
}) {
  return (
    <label className="grid min-w-0 gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Select value={value} onValueChange={change}>
        <SelectTrigger aria-label={label} className="w-full">
          <SelectValue placeholder="请选择" />
        </SelectTrigger>
        <SelectContent>
          {choices.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </label>
  )
}
