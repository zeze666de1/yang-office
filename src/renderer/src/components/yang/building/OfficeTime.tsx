import { useNowSnapshot } from '@/lib/window-activity/use-now'

const minuteOf = (now: number) => Math.floor(now / 60_000)

export function OfficeTime() {
  const minute = useNowSnapshot(1_000, minuteOf)
  return new Date(minute * 60_000).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit'
  })
}
