import hq from '../../../../../../resources/yang/scene/hq.png'
import desk from '../../../../../../resources/yang/scene/desk.png'
import studio from '../../../../../../resources/yang/scene/studio.png'
import lobby from '../../../../../../resources/yang/scene/lobby.png'
import workshop from '../../../../../../resources/yang/scene/workshop.png'
import library from '../../../../../../resources/yang/scene/library.png'
import cast from '../../../../../../resources/yang/scene/cast.png'
import step from '../../../../../../resources/yang/scene/step.png'
import stride from '../../../../../../resources/yang/scene/stride.png'

export const scenes = { hq, desk, studio, lobby, workshop, library }
export const sheets = [cast, step, stride]
export const portrait = (index: number) => ({
  backgroundImage: `url("${cast}")`,
  backgroundPosition: `${(index % 3) * 50}% ${Math.floor(index / 3) * 50}%`
})
