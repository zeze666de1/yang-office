import { engineering, finance } from './ledger-cuts'
import { designer, welcome } from './service-cuts'
import { knowledge, production } from './specialist-cuts'

// All paths are local to the original sheet crop. The same edge separates
// replacement hair from the visible face and keeps dye off the uniform.
export type TeamFrame = {
  size: number
  cx: number
  cy: number
  unit: number
  keep: string
  hairKeep?: string
  face: string
  hands: string
  profile?: string
  flipped?: boolean
  near: { x: number; y: number; rx: number; ry: number }
  far: { x: number; y: number; rx: number; ry: number }
  ear: { x: number; y: number }
}

type HairCut = Pick<TeamFrame, 'cx' | 'cy' | 'unit' | 'keep'>
export type PortraitCut = HairCut & { foreground: string; temple?: string; brim?: string }

type Team = {
  badge: HairCut
  portraits?: Partial<Record<'puzzled' | 'work', PortraitCut>>
  stance: TeamFrame
  step: TeamFrame
  stride: TeamFrame
  read: TeamFrame
  inspect: TeamFrame
}

const managerWalk = {
  size: 418,
  cx: 209,
  cy: 114,
  unit: 1.82,
  keep:
    'M0 167H172L196 161L202 151Q176 146 179 122L193 114L211 118Q211 81 231 70' +
    'Q264 56 278 94L290 169H418V418H0Z',
  profile: 'M0 0H251L270 70L222 136V218H0Z',
  face: 'M172 67H290V160L249 163L237 177L221 162L177 153Z',
  ear: { x: 194, y: 118 },
  near: { x: 250, y: 114, rx: 16, ry: 19 },
  far: { x: 279, y: 114, rx: 7, ry: 15 }
}

const manager: Team = {
  // Keep the chin on the hand and the pen above the left shoulder.
  portraits: {
    puzzled: {
      cx: 202,
      cy: 145,
      unit: 2.73,
      brim: 'M124 76H271V86L140 123Z',
      keep:
        'M0 205H114L148 202L142 198Q111 192 126 166L151 172L139 148Q143 125 182 110' +
        'L194 116L196 126Q209 130 223 98L256 104L273 149L265 192L243 217H410V410H0Z',
      foreground:
        'M0 340L103 276L172 222L145 183L151 131L175 115L201 137L244 115L260 164' +
        'L225 207L279 252H410V410H0Z'
    },
    work: {
      cx: 189,
      cy: 156,
      unit: 2.72,
      temple: 'M224 109L262 115L267 148L229 151Z',
      brim: 'M115 70H252V97L135 118Z',
      keep:
        'M0 171H125L131 142Q123 113 142 98L166 96Q174 110 179 134Q187 143 196 140L216 111' +
        'L233 117L249 125L253 150Q270 125 285 148Q293 168 258 180L248 190L274 211' +
        'H410V410H0Z',
      foreground:
        'M0 358H96L109 220L104 198L141 162L150 122L166 119L181 148L222 130L240 167L247 197' +
        'L289 233H410V410H0Z'
    }
  },
  badge: {
    cx: 187,
    cy: 145,
    unit: 2.28,
    keep:
      'M0 204H153L140 179Q115 170 121 147L130 143Q124 91 162 84L188 81L188 123' +
      'L215 105L241 116L242 141Q269 134 255 166L226 186L213 202H368V368H0Z'
  },
  // The manager alone faces left in cast.png. Leave the raised fist and
  // book in sheet space and reflect only the head's local coordinates.
  stance: {
    size: 418,
    cx: 234,
    cy: 109,
    unit: 1.73,
    flipped: true,
    keep:
      'M0 140H128L139 131Q122 76 162 60L176 56L179 87L198 70L224 79L233 106' +
      'Q257 90 261 112Q267 135 233 138L223 151L234 155H418V418H0Z',
    face: 'M127 48H270V138L196 170L138 139Z',
    hands: 'M90 154L109 142L134 150L125 186L102 198L91 180ZM251 258L285 245L300 262L282 282H256Z',
    near: { x: 210, y: 104, rx: 19, ry: 19 },
    far: { x: 258, y: 114, rx: 13, ry: 17 },
    ear: { x: 171, y: 116 }
  },
  step: {
    ...managerWalk,
    hands: 'M183 264L207 256L224 279L211 296L181 289ZM246 260L272 245L289 274L264 290Z'
  },
  stride: {
    ...managerWalk,
    hands: 'M166 244L196 224L214 250L192 266ZM274 200L296 185L319 210L296 232L273 224Z'
  },
  read: {
    size: 412,
    cx: 218,
    cy: 130,
    unit: 1.88,
    keep:
      'M0 161H163L163 151Q135 146 141 123L149 117L166 121Q167 76 210 77L227 82' +
      'L226 114L251 95L261 112L251 149L238 164H412V412H0Z',
    face: 'M135 75H263V147L214 174L179 161L135 146Z',
    hands: 'M135 222L163 219L177 233L168 260L141 258ZM260 235L289 224L300 247L288 269L260 262Z',
    near: { x: 200, y: 132, rx: 18, ry: 18 },
    far: { x: 239, y: 133, rx: 12, ry: 16 },
    ear: { x: 156, y: 127 }
  },
  inspect: {
    size: 412,
    cx: 234,
    cy: 146,
    unit: 1.9,
    keep:
      'M0 165H171L174 153Q154 147 161 126L173 122L190 135Q189 94 225 94L255 99' +
      'L247 134L274 114L280 137L268 160L253 178H412V412H0Z',
    face: 'M153 93H286V159L223 186L182 156L156 150Z',
    hands: 'M171 216L184 200L207 208L218 220L173 238ZM215 267L233 253L265 263L263 286L229 286Z',
    near: { x: 219, y: 146, rx: 18, ry: 18 },
    far: { x: 258, y: 149, rx: 12, ry: 15 },
    ear: { x: 173, y: 134 }
  }
}

// The old ponytail ends at y=200, left of the satchel. Only trim it on
// hair replacement: dye and skin edits still use the original silhouette.
const peopleWalkEdge =
  'L126 193L155 183L174 179L184 172L201 168L221 175L224 151' +
  'Q211 141 218 126L229 122L250 131Q276 111 280 67Q307 71 311 114L324 175H418V418H0Z'
const peopleWalk = {
  size: 418,
  cx: 244,
  cy: 123,
  unit: 1.94,
  keep: `M0 207${peopleWalkEdge}`,
  hairKeep: `M0 207H98${peopleWalkEdge}`,
  profile: 'M0 0H289L299 72L260 143V225H0Z',
  face: 'M211 63H322V160L260 181L212 166Z',
  near: { x: 288, y: 123, rx: 16, ry: 20 },
  far: { x: 316, y: 122, rx: 7, ry: 16 },
  ear: { x: 234, y: 134 }
}

const peopleWork = {
  size: 418,
  cx: 236,
  cy: 144,
  unit: 1.98,
  keep:
    'M0 247H145L157 212L169 190L178 184L173 161Q160 151 171 132L196 129' +
    'Q226 117 234 87Q273 85 277 124L270 159L272 168L314 170H418V418H0Z',
  face: 'M161 83H282V160L236 177L209 181L170 157Z',
  near: { x: 220, y: 144, rx: 18, ry: 19 },
  far: { x: 258, y: 143, rx: 12, ry: 16 },
  ear: { x: 184, y: 141 }
}
const ankles = 'M151 378L185 389L176 404H146ZM221 378H249L267 402H225Z'

const people: Team = {
  // Keep the hoop and the fingertip touching the cheek.
  portraits: {
    puzzled: {
      cx: 250,
      cy: 174,
      unit: 2.89,
      temple: 'M162 146L206 127L209 182L169 191Z',
      brim: 'M166 65H308V89L187 115Z',
      keep:
        'M0 386H136L145 346L147 328L149 319L141 300L152 288Q155 245 190 249L187 222' +
        'Q152 212 169 187L185 195L181 177Q222 154 221 90Q280 67 304 139L303 161' +
        'L317 201L324 216H414V414H0Z',
      foreground:
        'M0 405H148L161 302L183 263L207 255L224 238L206 209L216 161L249 105L292 141' +
        'L306 189L264 231L293 274L316 242H414V414H0Z'
    },
    work: {
      cx: 251,
      cy: 201,
      unit: 2.97,
      temple: 'M158 162L210 144L208 193L168 194Z',
      brim: 'M180 78H326V131L212 150Z',
      keep:
        'M0 385H97L113 338L124 316L118 298L129 283Q143 243 170 251L164 229' +
        'Q143 190 163 179L189 195L182 181Q242 171 250 120Q309 102 317 161L301 208' +
        'L298 228L283 246L315 253L325 240H414V414H0Z',
      foreground:
        'M0 402H118L140 320L154 275L199 259L186 218L204 189L263 144L303 176L280 232' +
        'L245 253L276 288H414V414H0Z'
    }
  },
  badge: {
    cx: 189,
    cy: 165,
    unit: 2.51,
    keep:
      'M0 322L82 310L88 271L103 239L130 232L154 230L162 219L128 218L119 193' +
      'Q106 160 132 157L135 146Q168 142 187 97Q226 96 244 135L247 164L257 177' +
      'L254 209L241 220L218 213L213 221L231 231L251 238L277 236H368V368H0Z'
  },
  stance: {
    size: 418,
    cx: 221,
    cy: 114,
    unit: 1.8,
    keep:
      'M0 206H110L119 181L132 172L142 165L164 173L166 158Q144 148 154 133' +
      'L174 127Q201 97 209 57Q243 51 259 89L270 117L285 134L285 115H418V418H0Z',
    face: 'M149 51H270V143L217 178L155 148Z',
    hands:
      'M111 230L129 220L141 249L121 258ZM288 157L309 123L320 113L326 130L360 136L352 154L300 173Z' +
      'M140 361L169 375L158 389L130 386ZM217 369H246L263 388H221Z',
    near: { x: 201, y: 120, rx: 20, ry: 19 },
    far: { x: 248, y: 105, rx: 13, ry: 18 },
    ear: { x: 167, y: 139 }
  },
  step: {
    ...peopleWalk,
    hands:
      'M202 266L231 265L239 290L212 298ZM268 257L291 254L307 277L282 291ZM190 376H219L236 394H197ZM227 341L247 354L245 363L229 358Z'
  },
  stride: {
    ...peopleWalk,
    hands:
      'M193 261L217 245L236 264L219 283ZM290 210L311 190L329 212L310 235ZM98 343L126 336L142 364L113 381ZM274 356L314 369L316 389H274Z'
  },
  read: {
    ...peopleWork,
    hands: `M192 229L207 213L237 219L211 254H193ZM268 234L288 221L311 239L289 263L269 256Z${ankles}`
  },
  inspect: {
    ...peopleWork,
    hands: `M194 223L207 202L237 211L240 227L206 244ZM261 237L285 227L304 245L287 267L263 257Z${ankles}`
  }
}

const fitted: Partial<Record<number, Team>> = {
  0: welcome,
  1: designer,
  3: production,
  4: manager,
  5: people,
  6: knowledge,
  7: engineering,
  8: finance
}

export function teamCuts(id: number) {
  return fitted[id]
}
