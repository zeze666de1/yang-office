'use strict'

// Vite imports the images. Keep the original source tree out of app.asar and
// expose attribution text as ordinary installed files alongside the licenses.
const assetFolders = ['expressions', 'interface', 'fonts', 'motor', 'rooms', 'scene']
const directories = `{${assetFolders.join(',')}}`
const notices =
  '{LICENSE,LICENCE,NOTICE,COPYING,OFL,license,licence,notice,copying,ofl}{,*.txt,*.md}'
const noticeFilter = `${directories}/**/{${notices},README.md}`
const noticeResources = [
  { from: 'resources/yang', to: 'licenses/yang-office', filter: [noticeFilter] },
  {
    from: 'config/scripts/yang-office/icon-NOTICE.txt',
    to: 'licenses/yang-office/icon/NOTICE.txt'
  },
  {
    from: 'src/renderer/src/components/yang/play/NOTICE.txt',
    to: 'licenses/yang-office/play/NOTICE.txt'
  }
]

module.exports = { assetFolders, directories, noticeFilter, noticeResources }
