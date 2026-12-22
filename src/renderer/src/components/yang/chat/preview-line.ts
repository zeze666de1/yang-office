import { Lexer, Parser, TextRenderer } from 'marked'

const parser = new Parser()
const plain = new TextRenderer()

// Only previews are flattened. Keep the original Markdown for message identity, files and replies.
export function previewLine(value: string) {
  const line = value.replace(/\s+/g, ' ').trim().slice(0, 240)
  return /[*~`]|__/.test(line) || line.includes('[')
    ? parser.parseInline(Lexer.lexInline(line), plain) || line
    : line
}
