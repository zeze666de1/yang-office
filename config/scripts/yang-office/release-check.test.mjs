import { afterEach, expect, it } from 'vitest'
import { createRequire } from 'node:module'
import { join, dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { resolveBuildSourceCommit } from '../build-identity/build-source-commit.mjs'
import { verifyPackage } from './release-check.mjs'
import { checkRendererNotices } from './renderer-notices.mjs'

const require = createRequire(import.meta.url)
const { createPackage, uncache } = require('@electron/asar')
const { createPack } = require('./asset-pack.cjs')
const { FileMatcher, copyFiles } = require('app-builder-lib/out/fileMatcher.js')
const builder = require('../../electron-builder.config.cjs')
const { assetFolders } = require('./asset-notices.cjs')
const metadata = require('../../../package.json')
const commit = '1234567890abcdef1234567890abcdef12345678'
const dirs = []
function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'yang-source-test-'))
  dirs.push(dir)
  return dir
}
afterEach(() => {
  for (const dir of dirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})
it('keeps authoring paths out of a portable atlas and rejects invalid frame bounds', () => {
  const { png, ...sample } = require('../../../docs/readme/office-chair.yang.json')
  const dir = temp()
  const image = join(dir, 'private-source-image.png')
  const input = join(dir, 'private-manifest.json')
  writeFileSync(image, Buffer.from(png, 'base64'))
  writeFileSync(input, JSON.stringify(sample))
  expect(JSON.parse(createPack(input, image))).toEqual({ ...sample, png })
  const parts = [{ ...sample.parts[0], frames: [{ rect: [0, 0, 21, 24] }] }]
  writeFileSync(input, JSON.stringify({ ...sample, parts }))
  expect(() => createPack(input, image)).toThrow()
  writeFileSync(input, JSON.stringify({ ...sample, path: image }))
  expect(() => createPack(input, image)).toThrow()
})

it('uses the commit in a source ZIP and rejects missing or malformed provenance', () => {
  const dir = temp()
  const marker = join(dir, '.yang-source-commit')
  expect(() => resolveBuildSourceCommit(dir)).toThrow('verified Yang Office')
  writeFileSync(marker, 'latest')
  expect(() => resolveBuildSourceCommit(dir)).toThrow('Invalid source')
  writeFileSync(marker, commit)
  expect(resolveBuildSourceCommit(dir)).toBe(commit)
})
it('copies only attribution files for every office art family', async () => {
  const base = temp()
  const src = join(base, 'source')
  const dest = join(base, 'licenses')
  const rules = builder.win.extraResources.find((item) => item.from === 'resources/yang')
  const appFilter = new FileMatcher(base, join(base, 'app'), (p) => p, [
    '**/*',
    ...builder.files.filter(
      (pattern) => typeof pattern === 'string' && pattern.startsWith('!resources/yang/')
    )
  ]).createFilter()
  for (const folder of ['expressions', 'fonts', 'interface', 'motor', 'scene', 'rooms']) {
    mkdirSync(join(src, folder), { recursive: true })
    for (const name of [
      'OFL-demo.txt',
      'NOTICE.txt',
      'LICENSE-test.md',
      'NOTICE-image.png',
      'demo.png',
      'demo.woff2',
      'metadata.json'
    ]) {
      writeFileSync(join(src, folder, name), 'fixture')
    }
    for (const name of ['demo.png', 'demo.woff2']) {
      expect(
        appFilter(join(base, 'resources/yang', folder, name), { isDirectory: () => false })
      ).toBe(false)
    }
  }
  await copyFiles([new FileMatcher(src, dest, (p) => p, rules.filter)], null, false)
  for (const folder of assetFolders) {
    expect(readdirSync(join(dest, folder)).sort()).toEqual([
      'LICENSE-test.md',
      'NOTICE.txt',
      'OFL-demo.txt'
    ])
  }
})
it('checks the embedded commit, renderer inputs, attribution and absence of an update feed', async () => {
  expect(checkRendererNotices()).toBeGreaterThan(0)
  const dir = temp()
  const file = (name) => {
    const dest = join(dir, name)
    mkdirSync(dirname(dest), { recursive: true })
    return dest
  }
  const license = 'resources/licenses/yang-office/'
  const matchers = builder.win.extraResources
    .filter((item) => item.to?.startsWith('licenses/yang-office'))
    .map(
      (item) =>
        new FileMatcher(resolve(item.from), join(dir, 'resources', item.to), (p) => p, item.filter)
    )
  await copyFiles(matchers, null, false)
  for (const item of [
    'README.md',
    'yang-office-windows.md',
    'yang-office-player.md',
    'icon/NOTICE.txt',
    'expressions/NOTICE.txt',
    'fonts/README.md',
    'fonts/OFL-FusionPixel.txt',
    'fonts/OFL-NotoSansSC.txt',
    'fonts/Fusion-LICENSES/ark-pixel/OFL.txt',
    'fonts/Fusion-LICENSES/boutique-bitmap-9x9/OFL.txt',
    'fonts/Fusion-LICENSES/galmuri/LICENSE.txt',
    'interface/NOTICE.txt',
    'motor/NOTICE.txt',
    'scene/NOTICE.txt',
    'scene/LICENSE-Claw-Empire.txt',
    'rooms/NOTICE.txt',
    'play/NOTICE.txt'
  ]) {
    expect(existsSync(join(dir, license, item))).toBe(true)
  }
  for (const folder of assetFolders) {
    const source = join('resources/yang', folder)
    if (!existsSync(source)) {
      continue
    }
    for (const name of readdirSync(source, { recursive: true, encoding: 'utf8' })) {
      if (folder === 'motor' && name === 'helmet.png') {
        continue
      }
      if (/\.(png|woff2)$/.test(name)) {
        // Vite adds a content hash. Keep both scene/stride.png and expressions/stride.png.
        copyFileSync(
          join(source, name),
          file(join('resources/app.asar.unpacked/out/renderer/assets', `${folder}-${name}`))
        )
      }
    }
  }
  for (const item of [
    'Yang Office.exe',
    'resources/bin/orca.exe',
    'resources/cli/yang-office.exe'
  ]) {
    writeFileSync(file(item), 'placeholder')
  }
  writeFileSync(
    file('archive/package.json'),
    JSON.stringify({
      name: metadata.name,
      version: metadata.version,
      orcaSigningProvider: 'unsigned'
    })
  )
  writeFileSync(file('archive/out/main/index.js'), JSON.stringify(commit))
  await createPackage(join(dir, 'archive'), file('resources/app.asar'))
  expect(verifyPackage(dir, commit)).toMatch(/^[0-9a-f]{64}$/)
  expect(() => verifyPackage(dir, 'f'.repeat(40))).toThrow('Missing source commit')
  const helmet = file('resources/app.asar.unpacked/out/renderer/assets/motor-helmet-ant.png')
  const absent = `${helmet}.absent`
  renameSync(helmet, absent)
  expect(() => verifyPackage(dir, commit)).toThrow('Missing renderer input motor/helmet-ant.png')
  renameSync(absent, helmet)
  writeFileSync(file('resources/app-update.yml'), 'blocked')
  expect(() => verifyPackage(dir, commit)).toThrow()
  rmSync(file('resources/app-update.yml'))
  writeFileSync(file('archive/resources/yang/rooms/private.yang.json'), '{}')
  uncache(file('resources/app.asar'))
  await createPackage(join(dir, 'archive'), file('resources/app.asar'))
  expect(() => verifyPackage(dir, commit)).toThrow('Unexpected private files')
})
