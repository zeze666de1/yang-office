import { describe, expect, it } from 'vitest'
import { BOT_TEXT_LEFT_OUT, redactBotText } from './bot-text-scan'

describe('Windows links in imported replies', () => {
  const west = '[West](F:/sample/repeat-pin-west)'
  const east = '[East](D:\\sample\\repeat-pin-east)'

  it('preserves adjacent absolute links verbatim, including table rows', () => {
    const reply = [`${west} · ${east}`, `| ${east} | ${west} |`].join('\n')
    expect(redactBotText(reply)).toEqual({ text: reply, leftOut: 0 })
  })

  it('still removes assignments before, inside and after a linked path', () => {
    for (const line of [
      `PIN: 3210 ${west} ${east}`,
      `${east} ${west} PIN is 3210`,
      `${west} ${east} PIN = 3210`,
      `[West](F:/sample/pin=3210) ${east}`
    ]) {
      expect(redactBotText(line)).toEqual({ text: BOT_TEXT_LEFT_OUT, leftOut: 1 })
    }
  })
})
