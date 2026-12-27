'use strict'

// Node 24, offline. Source paths are explicit arguments, never taken from a manifest.
const { createHash } = require('node:crypto')
const { readFileSync, statSync, writeFileSync } = require('node:fs')
const { PNG } = require('pngjs')
const { readPngDimensions } = require('../../../src/shared/file-preview/raster-image-dimensions.ts')
const {
  parseAssetPack,
  maxAssetPackBytes,
  maxAssetPngBytes
} = require('../../../src/shared/yang-asset-pack.ts')

function read(path, limit) {
  const file = statSync(path)
  if (!file.isFile() || !file.size || file.size > limit) {
    throw new Error('Input must be a regular, nonempty file within the pack size limit.')
  }
  return readFileSync(path)
}

function createPack(manifestPath, imagePath) {
  const source = JSON.parse(read(manifestPath, maxAssetPackBytes).toString('utf8'))
  const bytes = read(imagePath, maxAssetPngBytes)
  const size = readPngDimensions(bytes)
  if (!size) {
    throw new Error('Expected a PNG atlas.')
  }
  const pack = parseAssetPack({
    ...source,
    ...size,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    png: bytes.toString('base64')
  })
  PNG.sync.read(bytes)
  const output = `${JSON.stringify(pack)}\n`
  if (Buffer.byteLength(output) > maxAssetPackBytes) {
    throw new Error('Pack exceeds the 10 MiB delivery limit.')
  }
  return output
}

if (require.main === module) {
  const [manifest, png, output] = process.argv.slice(2)
  if (!manifest || !png || !output?.endsWith('.yang.json')) {
    throw new Error('Usage: node asset-pack.cjs manifest.json sheet.png new-file.yang.json')
  }
  writeFileSync(output, createPack(manifest, png), { flag: 'wx' })
}

module.exports = { createPack }
