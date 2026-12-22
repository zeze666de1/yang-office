import { vi } from 'vitest'

type TextMeasurement = { measureText(text: string): Pick<TextMetrics, 'width'> }

/** Spy on the general overload so a provider's WebGPU overload cannot narrow the mock. */
export function stubCanvasMeasureText(widthOf = (text: string) => text.length * 7): void {
  const canvas: {
    getContext(id: string, options?: unknown): RenderingContext | TextMeasurement | null
  } = HTMLCanvasElement.prototype
  const original = canvas.getContext
  const context: TextMeasurement = { measureText: (text) => ({ width: widthOf(text) }) }
  vi.spyOn(canvas, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    id,
    options
  ) {
    return id === '2d' ? context : original.call(this, id, options)
  })
}
