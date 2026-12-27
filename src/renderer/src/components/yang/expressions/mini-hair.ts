// The packaged renderer loads local files, which cannot rely on fetch(file:).
function readPng(src: string) {
  return new Promise<Blob>((resolve, reject) => {
    const request = new XMLHttpRequest()
    request.open('GET', src)
    request.responseType = 'blob'
    request.timeout = 8000
    request.onloadend = () => {
      const png: unknown = request.response
      if (png instanceof Blob && png.size && (request.status === 200 || request.status === 0)) {
        resolve(png)
      } else {
        reject(new Error('Hair atlas unavailable'))
      }
    }
    request.send()
  })
}

async function decode(png: Blob, image = new Image()) {
  const url = URL.createObjectURL(png)
  try {
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

// A shared atlas can retain the scale of the first draw of a cropped braid.
export function thumbnailSource<T extends object>(load: (png: Blob) => Promise<T>) {
  let sample: T | undefined
  let pending: Promise<void> | undefined
  let failed = false
  let release: ReturnType<typeof setTimeout> | undefined
  function touch() {
    clearTimeout(release)
    release = setTimeout(() => {
      sample = undefined
    }, 30000)
  }
  return {
    prepare(png: Blob) {
      if (failed || sample) {
        return
      }
      pending ??= load(png)
        .then((image) => {
          sample = image
          touch()
        })
        .catch(() => {
          failed = true
        })
        .finally(() => {
          pending = undefined
        })
      return pending
    },
    current() {
      if (sample) {
        touch()
      }
      return sample
    }
  }
}

type Atlas = { png: Blob; mini: ReturnType<typeof thumbnailSource<HTMLImageElement>> }
const atlases = new WeakMap<CanvasImageSource, Atlas>()
const waiting = new WeakMap<HTMLCanvasElement, Promise<void>>()

export async function loadHairAtlas(src: string, image: HTMLImageElement) {
  try {
    const png = await readPng(src)
    await decode(png, image)
    atlases.set(image, { png, mini: thumbnailSource(decode) })
  } catch {
    image.src = src
    await image.decode()
  }
}

export function miniHair(canvas: HTMLCanvasElement, source: CanvasImageSource) {
  const atlas = atlases.get(source)
  if (!atlas) {
    return source
  }
  const pending = atlas.mini.prepare(atlas.png)
  if (pending) {
    waiting.set(canvas, pending)
  }
  return atlas.mini.current() ?? source
}

export function takeMiniDecode(canvas: HTMLCanvasElement) {
  const pending = waiting.get(canvas)
  if (pending) {
    waiting.delete(canvas)
  }
  return pending
}
