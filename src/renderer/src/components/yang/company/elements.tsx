import type { ReactNode } from 'react'
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue
} from '@/components/ui/select'

export const hint = 'text-xs leading-relaxed text-muted-foreground'
export const row = 'flex min-w-0 flex-wrap items-center gap-2'
export const box = 'min-w-0 space-y-3 rounded-xl border bg-card p-3 text-card-foreground'
export const heading = 'text-sm font-semibold leading-snug'

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid min-w-0 gap-1.5 text-xs font-medium">
      {label}
      {children}
    </label>
  )
}

export function Choice({
  label,
  value,
  options,
  onChange
}: {
  label: string
  value: string
  options: [string, string, string?][]
  onChange: (value: string) => void
}) {
  return (
    <div className="grid min-w-0 gap-1.5 text-xs font-medium">
      <span>{label}</span>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger aria-label={label} size="sm" className="w-full min-w-0">
          <span className="min-w-0 truncate">
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          {options.map(([key, text, description]) => (
            <SelectItem
              key={key}
              value={key}
              description={
                description ? (
                  <span className="block max-w-[min(24rem,calc(100vw-5rem))] whitespace-normal wrap-anywhere">
                    {description}
                  </span>
                ) : undefined
              }
            >
              {text}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function Problem({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="text-xs text-destructive">
      {message}
    </p>
  ) : null
}

export function explain(err: unknown): string {
  return err instanceof Error ? err.message : '暂未核实，改动未确认。'
}
