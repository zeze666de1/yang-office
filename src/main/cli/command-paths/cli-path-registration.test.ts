import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { removeTreeSync } from '../../../shared/file-write/windows-transient-lock-removal'
import { CliInstaller } from '../cli-installer'

describe('Windows CLI PATH registration with quoted entries', () => {
  it('recognizes, avoids duplicating, and removes quoted user PATH entries', async () => {
    const root = mkdtempSync(join(tmpdir(), 'orca-cli-path-'))
    try {
      const localAppData = join(root, 'John Smith', 'Local')
      const resourcesPath = join(localAppData, 'Programs', 'Yang Office', 'resources')
      const binDir = join(resourcesPath, 'cli')
      mkdirSync(binDir, { recursive: true })
      writeFileSync(join(binDir, 'yang-office.exe'), 'stub')

      const upstream = '"%LOCALAPPDATA%\\Programs\\orca\\resources\\bin"'
      let registryPath = `"%LOCALAPPDATA%\\Programs\\Yang Office\\resources\\cli\\";${upstream};C:\\Tools`
      const written: [string, boolean][] = []
      const installer = new CliInstaller({
        platform: 'win32',
        isPackaged: true,
        resourcesPath,
        userDataPath: join(root, 'userData'),
        execPath: join(root, 'Yang Office.exe'),
        appPath: root,
        homePath: root,
        localAppDataPath: localAppData,
        userPathReader: async () => ({ state: 'success', value: registryPath, expandable: true }),
        userPathWriter: async (next, expandable) => {
          written.push([next, expandable])
          registryPath = next
        },
        userPathCacheInvalidator: () => {},
        windowsEnvironment: { LOCALAPPDATA: localAppData }
      })

      expect(await installer.getStatus()).toMatchObject({
        commandName: 'yang-office',
        commandPath: join(binDir, 'yang-office.exe'),
        state: 'installed',
        pathConfigured: true
      })

      await installer.install()
      expect(written).toEqual([])

      registryPath = `"${binDir}";${upstream};"C:\\Program Files\\Tools"`
      await installer.remove()
      // The REG_EXPAND_SZ type must survive the write, or Windows stops expanding %VAR% entries.
      expect(written).toEqual([[`${upstream};"C:\\Program Files\\Tools"`, true]])
      await installer.install()
      expect(written[1]).toEqual([`${upstream};"C:\\Program Files\\Tools";${binDir}`, true])
    } finally {
      removeTreeSync(root)
    }
  })
})
