import { isUtf8 } from 'node:buffer'
import { createHash } from 'node:crypto'
import { realpath } from 'node:fs/promises'
import { join } from 'node:path'
import { deliveryTextKind, type Delivery } from '../../shared/yang-deliveries'
import { verifyVersion } from './yang-delivery-versions'
import {
  openAuthorizedDocPreviewTarget,
  DOC_PREVIEW_MAX_TEXT_BYTES
} from '../../shared/document-preview/doc-preview-file-access'
import { readNodeFileHandleWithinLimit } from '../../shared/file-content/node-bounded-file-reader'
import { decodeTextWithByteOrderMark } from '../../shared/text/byte-order-mark'

export async function readFrozenText(
  root: string,
  path: string,
  file: Delivery
): Promise<Delivery> {
  if (!deliveryTextKind(file.filename)) {
    throw new Error('此格式请定位留版查看。')
  }
  const { handle, canonicalTarget, stats } = await openAuthorizedDocPreviewTarget({
    boundaryPath: root,
    entryPath: path,
    targetPath: path,
    implicitRootPath: null,
    authorizedRootPaths: []
  })
  try {
    if (
      canonicalTarget !== join(await realpath(root), file.id, file.filename) ||
      stats.size !== file.bytes
    ) {
      throw new Error('这份留版已变化。')
    }
    if (stats.size > DOC_PREVIEW_MAX_TEXT_BYTES) {
      throw new Error('文件超过 10 MB，请定位留版查看。')
    }
    const { buffer } = await readNodeFileHandleWithinLimit(handle, DOC_PREVIEW_MAX_TEXT_BYTES)
    const end = await handle.stat()
    if (
      buffer.length !== file.bytes ||
      stats.size !== end.size ||
      stats.mtimeMs !== end.mtimeMs ||
      stats.ctimeMs !== end.ctimeMs
    ) {
      throw new Error('读取期间留版发生变化，请重新核对。')
    }
    if (file.sha256) {
      await verifyVersion(root, file, buffer)
    }
    const bom16 = buffer.length >= 2 && [0xfffe, 0xfeff].includes(buffer.readUInt16LE())
    const content = decodeTextWithByteOrderMark(buffer)
    if (
      content === undefined ||
      content.includes('\0') ||
      (bom16 ? buffer.length % 2 !== 0 : !isUtf8(buffer))
    ) {
      throw new Error('无法按文本读取，请定位留版查看。')
    }
    return file.sha256
      ? { ...file, previewText: content, integrity: 'verified' }
      : {
          ...file,
          integrity: 'legacy',
          previewText: content,
          reviewDigest: createHash('sha256').update(buffer).digest('hex')
        }
  } finally {
    await handle.close()
  }
}
