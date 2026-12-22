import { useEffect, useState } from 'react'
import type { Delivery } from '../../../../../shared/yang-deliveries'
export const imageFile = /\.(?:png|webp|gif|jpe?g)$/i
export function usePicture(row?: Delivery) {
  const id = row && imageFile.test(row.filename) ? row.id : undefined
  const [value, store] = useState<{ id: string; url?: string; problem?: string }>()
  useEffect(() => {
    if (!id || !window.api.yangDeliveries) {
      return
    }
    let live = true
    void window.api.yangDeliveries({ action: 'preview', id }).then(
      (entries) => {
        const url = entries.find((r) => r.id === id)?.preview
        if (live) {
          store({ id, url, problem: !url ? '本版图片暂时无法预览' : undefined })
        }
      },
      () => {
        if (live) {
          store({ id, problem: '请在成品柜定位原件。' })
        }
      }
    )
    return () => {
      live = false
    }
  }, [id])
  return id && value?.id === id ? value : undefined
}
