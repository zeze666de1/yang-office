import { useIntlLocale } from '@/i18n/use-translate'
import { useEffect, useState, type RefObject } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { Slider } from '@/components/ui/slider'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { decodeBase64Bytes } from '@/lib/base64-bytes'
import type { NativeChatComposerHandle } from '@/components/native-chat/composer/native-chat-composer-types'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { BOT_GROUP_DRAFT_SCOPE_PREFIX } from '@/components/native-chat/drafts/native-chat-draft-scope'
import { prefillArtDraft } from './art-draft'
import { updateDesk } from '../chat/inbox-store'

type Props = {
  agent?: string
  row: Delivery
  rows: Delivery[]
  composerRef?: RefObject<NativeChatComposerHandle | null>
}
const picture = (row: Delivery) => /\.(png|webp|gif|jpe?g)$/i.test(row.filename)

function usePreview(id: string) {
  const [shown, setShown] = useState<{ id: string; url?: string; error?: string }>()
  useEffect(() => {
    if (!id || !window.api.yangDeliveries) {
      return
    }
    let live = true
    void window.api
      .yangDeliveries({ action: 'preview', id })
      .then((entries) => {
        const url = entries.find((r) => r.id === id)?.preview
        if (!url) {
          throw new Error('没有收到该版本的预览。')
        }
        if (live) {
          setShown({ id, url })
        }
      })
      .catch((e: unknown) => {
        if (live) {
          setShown({ id, error: e instanceof Error ? e.message : '请定位文件查看。' })
        }
      })
    return () => {
      live = false
    }
  }, [id])
  return shown?.id === id ? shown : undefined
}

function Proof({ row, rows, composerRef, agent, close }: Props & { close: () => void }) {
  const locale = useIntlLocale()
  const others = rows.filter((r) => r.room === row.room && r.id !== row.id && picture(r))
  const [other, setOther] = useState('')
  const [amount, setAmount] = useState(50)
  const [working, setWorking] = useState(false)
  const current = usePreview(row.id)
  const reference = usePreview(other)
  const edit = async () => {
    const box = composerRef?.current
    if (!box?.attachGeneratedImage || !box.acceptsText() || box.isComposing?.() || !current?.url) {
      toast.error('请先完成当前输入或待答，再添加参考图。')
      return
    }
    setWorking(true)
    try {
      const png = decodeBase64Bytes(current.url.slice(current.url.indexOf(',') + 1))
      const chip = await box.attachGeneratedImage(new Blob([png], { type: 'image/png' }), {
        png,
        fileName: row.filename
      })
      if (!chip) {
        toast.error('该会话暂不能接收参考图。')
      } else {
        prefillArtDraft(BOT_GROUP_DRAFT_SCOPE_PREFIX + row.room, 'edit', { agent })
        toast.success('已放入原群草稿，补上修改要求再发送。')
        close()
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '没有完成附图。')
    }
    setWorking(false)
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>{row.filename}</DialogTitle>
        <DialogDescription>
          {row.author} · {new Date(row.recorded).toLocaleString(locale)} ·{' '}
          {row.adopted ? '已采用' : '留版'}
        </DialogDescription>
      </DialogHeader>
      {others.length > 0 && (
        <Select value={other || 'none'} onValueChange={(id) => setOther(id === 'none' ? '' : id)}>
          <SelectTrigger aria-label="对比同一话题的版本">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">仅看这版</SelectItem>
            {others.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                对比 {r.filename} · {new Date(r.recorded).toLocaleString(locale)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {(current?.error || reference?.error) && (
        <p role="alert">{current?.error || reference?.error}</p>
      )}
      <div className="relative h-[45vh] overflow-hidden rounded-md bg-muted">
        {current?.url ? (
          <img
            src={current.url}
            alt="当前留版"
            className="absolute inset-0 size-full object-contain"
          />
        ) : (
          <p>正在核对留版…</p>
        )}
        {reference?.url && (
          <>
            <img
              src={reference.url}
              alt="对比版本"
              className="absolute inset-0 size-full bg-muted object-contain"
              style={{ clipPath: `inset(0 ${100 - amount}% 0 0)` }}
            />
            <span
              className="absolute inset-y-0 border-l-2 border-primary"
              style={{ left: `${amount}%` }}
            />
          </>
        )}
      </div>
      {reference?.url && (
        <>
          <p className="text-xs">左边为对比版本，右边为当前留版。拖动滑块查看差异。</p>
          <Slider
            value={[amount]}
            thumbLabels={['对比分界']}
            onValueChange={([value]) => setAmount(value)}
          />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        {composerRef && current?.url?.startsWith('data:image/png;') && (
          <Button disabled={working} onClick={() => void edit()}>
            用当前留版改图
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() =>
            void updateDesk({ action: 'adopt', id: row.id, value: !row.adopted }).catch(() =>
              toast.error('采用状态未确认。')
            )
          }
        >
          {row.adopted ? '撤销采用' : '采用当前留版'}
        </Button>
      </div>
    </>
  )
}

export function ArtProof(props: Props) {
  const [open, setOpen] = useState(false)
  if (!picture(props.row)) {
    return null
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="xs" variant="outline">
          灯箱
        </Button>
      </DialogTrigger>
      <DialogContent
        data-yo-portal="lightbox"
        scrollable
        surface="yang-paper"
        className="max-h-[90vh] sm:max-w-3xl"
      >
        {open && <Proof {...props} close={() => setOpen(false)} />}
      </DialogContent>
    </Dialog>
  )
}
