import { Button } from '@/components/ui/button'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { roomArt } from '../rooms/catalog'
import { scenes } from '../scene/art'
import { MotorArt } from './index'
import { MotorInlay } from './Inlay'
import '../office.css'
import '../illustration/skin.css'
import '../illustration/tower.css'

async function loaded(frame: HTMLElement) {
  const urls = new Set(
    Array.from(frame.querySelectorAll<SVGImageElement>('image'), (element) => element.href.baseVal)
  )
  for (const element of frame.querySelectorAll<HTMLElement>('[style]')) {
    const match = element.style.backgroundImage.match(/url\("(.+)"\)/)
    if (match) {
      urls.add(match[1])
    }
  }
  await Promise.all(
    Array.from(urls, (src) => {
      const img = new Image()
      img.src = src
      return img.decode()
    })
  )
}

export const collection = defineFixture({
  interact: loaded,
  width: 820,
  render: () => (
    <div className="yo-paper grid gap-3 p-4">
      <div className="ga-panel flex items-center justify-evenly gap-2 p-5">
        <MotorArt part="bike" width={460} title="赤焰街车" />
        <div className="grid justify-items-center gap-2">
          <MotorArt part="helmet" width={144} title="红纹全盔" />
          <MotorArt part="suit" width={184} title="骑行夹克" />
        </div>
      </div>
      <div className="ga-bar flex items-center justify-evenly p-3">
        <Button variant="ghost" surface="office-art" className="h-auto" aria-label="车盔陈列">
          <MotorArt part="display" width={122} />
        </Button>
        <Button variant="ghost" aria-label="街边" surface="office-art" className="size-[86px]">
          <MotorArt part="street" width="100%" />
        </Button>
        <MotorArt part="bike" width={66} />
        <MotorArt part="street" width={42} />
        {[48, 32, 24, 20, 16].map((width) => (
          <Button
            variant="ghost"
            aria-label="头盔"
            key={width}
            surface="office-art"
            className="h-auto"
          >
            <MotorArt part="helmet" width={width} />
          </Button>
        ))}
      </div>
    </div>
  )
})

export const placement = defineFixture({
  interact: loaded,
  width: 800,
  render: () => (
    <div className="yo-paper grid gap-2">
      <div
        className="relative aspect-[3/2]"
        style={{ background: `url("${roomArt('boss').url}") 0 0 / 200% 200%` }}
      >
        <MotorArt
          part="display"
          width="13.4%"
          className="absolute left-[65.8%] top-[9.6%] h-[15.8%] drop-shadow-sm"
        />
      </div>
      <div className="ga-map-street relative h-16">
        <MotorArt
          part="street"
          width={60}
          className="absolute bottom-[6%] left-[37%] -translate-x-1/2 drop-shadow-sm"
        />
      </div>
      <div className="ga-map-street relative h-[1.55rem]">
        <MotorArt
          part="street"
          width="1.5rem"
          className="absolute bottom-0 left-[37%] -translate-x-1/2"
        />
      </div>
    </div>
  )
})

export const inlays = defineFixture({
  interact: loaded,
  width: 800,
  render: () => (
    <div className="yo-paper flex flex-wrap">
      <div className="relative h-60 w-full overflow-hidden">
        <div
          className="absolute h-[512px] w-full"
          style={{ background: `url("${roomArt('maintenance').url}") 0 100% / 200% 200%` }}
        >
          <MotorInlay scene="maintenance" />
        </div>
      </div>
      {(
        [
          ['hq', -824, -684, 420],
          ['desk', -1042, -300, 240],
          ['workshop', -1428, -10, 108]
        ] as const
      ).map(([scene, left, top, width]) => (
        <div key={scene} className="relative h-64 overflow-hidden" style={{ width }}>
          <div
            className="absolute h-[1024px] w-[1536px]"
            style={{ backgroundImage: `url("${scenes[scene]}")`, left, top }}
          >
            <MotorInlay scene={scene} />
          </div>
        </div>
      ))}
    </div>
  )
})
