import { useLocalImageSrcResult } from '@/components/editor/document-images/useLocalImageSrc'
import {
  LOCAL_STAGED_IMAGE_CONTEXT,
  TRANSCRIPT_IMAGE_ACCESS
} from '@/components/native-chat/media/images/transcript-image-source'
import type { Delivery } from '../../../../../shared/yang-deliveries'
import { citation, Reveal } from '../building/stations/editions'
import { usePicture } from '../building/use-picture'
import { hint, row } from '../company/elements'
import { referenceImages } from '../studio/reference-images'
import { TextProof } from '../TextProof'
import type { WorkAttachment } from './model'

export function Attachment({ item }: { item: WorkAttachment }) {
  let path: string | undefined
  try {
    path = referenceImages([item])[0]
  } catch {
    path = undefined
  }
  const image = useLocalImageSrcResult(
    path,
    '',
    undefined,
    LOCAL_STAGED_IMAGE_CONTEXT,
    TRANSCRIPT_IMAGE_ACCESS
  )
  return (
    <figure className="space-y-1">
      {image.src && (
        <img
          src={image.src}
          alt={item.label}
          className="max-h-44 max-w-full rounded-md border object-contain"
        />
      )}
      <figcaption className={hint}>
        参考图 · {item.label}
        {item.version === 'chat-image' &&
          (!path || image.status === 'failed') &&
          ' · 原图暂不可读，请重新附图。'}
      </figcaption>
    </figure>
  )
}

export function SavedVersion({ file, label }: { file?: Delivery; label: string }) {
  const image = usePicture(file)
  if (!file) {
    return <p className={hint}>{label} · 未在原话题核对到此版，暂不可用。</p>
  }
  return (
    <figure className="min-w-0 space-y-1 rounded-md border p-2">
      <strong className="text-xs">{label}</strong>
      {image?.url && (
        <img
          src={image.url}
          alt={`${label} · ${file.filename}`}
          className="max-h-44 max-w-full rounded-md object-contain"
        />
      )}
      <figcaption className={hint}>{citation(file)}</figcaption>
      {image?.problem && <p className={hint}>{image.problem}</p>}
      <div className={row}>
        <Reveal row={file} />
        <TextProof row={file} />
      </div>
    </figure>
  )
}
