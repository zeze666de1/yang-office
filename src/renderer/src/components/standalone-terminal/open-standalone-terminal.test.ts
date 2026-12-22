// @vitest-environment happy-dom
import { Terminal } from '@xterm/xterm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { stubCanvasMeasureText } from '@/test-support/monaco/canvas-measure-text-stub'
import { TerminalKittyKeyboardModeTracker } from '../../../../shared/terminal/protocol/input-modes/terminal-kitty-keyboard-mode-tracker'
import { setRendererUiLanguage } from '@/i18n/i18n'
import { openStandaloneTerminal } from './open-standalone-terminal'

vi.mock('@/store/index', () => ({
  useAppStore: {
    getState: () => ({ keybindings: {} })
  }
}))

describe('openStandaloneTerminal promptLabel localization', () => {
  let container: HTMLDivElement

  beforeEach(async () => {
    stubCanvasMeasureText(() => 10)
    await setRendererUiLanguage('en')
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    container.remove()
    await setRendererUiLanguage('en')
    if (Terminal.strings) {
      Terminal.strings.promptLabel = 'Terminal input'
    }
  })

  it('synchronizes textarea aria-label and promptLabel on language change and stops on dispose', async () => {
    const standalone = openStandaloneTerminal({
      container,
      options: { cols: 80, rows: 24, allowProposedApi: true },
      kittyKeyboardModes: new TerminalKittyKeyboardModeTracker({ kittyKeyboard: false }),
      sessionKey: 'plain-ssh:test',
      sendInput: () => true,
      answersQueries: false,
      getSettings: () => null,
      getMacOptionAsAlt: () => 'false',
      getTerminalInput: () => null
    })

    if (!standalone) {
      throw new Error('Expected openStandaloneTerminal to return a terminal')
    }
    const textarea = standalone.terminal.textarea
    if (!textarea) {
      throw new Error('Expected xterm helper textarea to be mounted')
    }
    expect(Terminal.strings.promptLabel).toBe('Terminal input')
    expect(textarea.getAttribute('aria-label')).toBe('Terminal input')

    await setRendererUiLanguage('zh-Hant')
    expect(Terminal.strings.promptLabel).toBe('終端機輸入')
    expect(textarea.getAttribute('aria-label')).toBe('終端機輸入')

    standalone.dispose()
    standalone.dispose()

    await setRendererUiLanguage('en')
    expect(Terminal.strings.promptLabel).toBe('終端機輸入')
    expect(textarea.getAttribute('aria-label')).toBe('終端機輸入')
  })
})
