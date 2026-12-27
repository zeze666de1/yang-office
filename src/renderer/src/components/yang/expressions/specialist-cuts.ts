// Local to the original 418px room cells and the action crops in index.ts.
// Production goggles are part of the old fringe. The gloves and spanners
// stay with the apron, outside the skin and hair masks.
const productionWalk = {
  size: 418,
  cx: 229,
  cy: 114,
  unit: 1.87,
  keep:
    'M0 164H177L214 156L229 147L220 143Q200 139 210 119L222 116L242 126' +
    'L244 99Q277 90 285 78L298 97L299 119L312 151H418V418H0Z',
  profile: 'M0 0H264L288 73L244 114V218H0Z',
  face: 'M199 76H306V163L234 167L201 141Z',
  near: { x: 277, y: 113, rx: 16, ry: 18 },
  far: { x: 301, y: 113, rx: 7, ry: 15 },
  ear: { x: 219, y: 127 }
}

export const production = {
  badge: {
    cx: 190,
    cy: 155,
    unit: 2.4,
    keep:
      'M0 221H112L139 212L157 205L133 193Q111 185 118 161L129 154L139 160' +
      'L137 134L172 115L166 135L207 111L240 129L245 158L257 153Q268 179 244 191' +
      'L222 205L248 220H368V368H0Z'
  },
  stance: {
    size: 418,
    cx: 224,
    cy: 114,
    unit: 1.88,
    // Climb the transparent gap from the glove to the spanner's jaws.
    keep:
      'M0 160H174L199 155L195 149Q155 148 161 124Q165 113 188 124L187 104' +
      'L207 92L218 96L244 79Q267 88 268 108L263 135L273 152L281 137L292 92L302 74H418V418H0Z',
    face: 'M154 72H272V148L221 163L163 146Z',
    hands: 'M114 208L123 200L154 214L170 224L147 244L118 229ZM264 219L279 202L304 221L286 239Z',
    near: { x: 206, y: 115, rx: 18, ry: 18 },
    far: { x: 257, y: 108, rx: 12, ry: 17 },
    ear: { x: 173, y: 131 }
  },
  step: {
    ...productionWalk,
    hands: 'M173 260L212 254L221 267L188 275ZM264 242L277 241L283 259L271 261Z'
  },
  stride: {
    ...productionWalk,
    hands: 'M157 211L187 202L205 224L179 245ZM282 211L296 197L319 211L297 236Z'
  },
  // action-team.png starts at x=31 here, then x=417 for the bent pose.
  // The far lens dips as the wrench comes down towards the gear.
  read: {
    size: 396,
    cx: 214,
    cy: 131,
    unit: 1.89,
    keep:
      'M0 125H115L123 134L136 133L143 152L163 157L184 156L169 153' +
      'Q144 148 153 125L178 135L180 111L203 102L215 112L244 84L259 111L251 145L264 157H396V396H0Z',
    face: 'M148 77H259V150L209 174L153 152Z',
    hands: 'M113 210L129 202L144 212L137 237L116 235Z',
    near: { x: 201, y: 132, rx: 17, ry: 17 },
    far: { x: 244, y: 131, rx: 11, ry: 16 },
    ear: { x: 162, y: 136 }
  },
  inspect: {
    size: 396,
    cx: 232,
    cy: 155,
    unit: 1.98,
    keep:
      'M0 153H160L172 155Q150 138 163 126L188 139L207 121L226 117L220 141' +
      'L262 118L275 146L252 177L287 180H396V396H0Z',
    face: 'M153 110H276L260 175L212 190L186 160L166 151Z',
    hands: 'M120 197L130 178L167 188L154 219L130 213Z',
    near: { x: 211, y: 152, rx: 17, ry: 17 },
    far: { x: 252, y: 156, rx: 12, ry: 15 },
    ear: { x: 169, y: 139 }
  }
}

// Separate the long braid and its bow from the book bag, skirt ribbon and
// green sleeve. The raised hand is in front of the far rim in the room.
const knowledgeWalk = {
  size: 418,
  cx: 228,
  cy: 112,
  unit: 1.86,
  keep:
    'M0 296H95L104 272L115 240L128 220L137 205L155 196L169 184L198 169L214 160L227 151L231 147' +
    'Q198 147 205 121L212 115L231 117Q261 101 274 56Q294 55 297 82L311 91V166H418V418H0Z',
  profile: 'M0 0H264L294 57L242 110V196H0Z',
  face: 'M200 49H309V157L231 161L201 141Z',
  near: { x: 273, y: 106, rx: 17, ry: 20 },
  far: { x: 301, y: 103, rx: 7, ry: 16 },
  ear: { x: 222, y: 125 }
}

export const knowledge = {
  badge: {
    cx: 205,
    cy: 169,
    unit: 2.47,
    keep:
      'M120 368L122 292L132 258L145 239L165 232L187 222L187 215L159 201' +
      'Q119 200 134 170L151 169L151 144Q189 137 196 100Q242 88 262 141' +
      'L276 157L273 189L254 203L234 217L256 226H368V368Z'
  },
  stance: {
    size: 418,
    cx: 228,
    cy: 116,
    unit: 1.93,
    keep:
      'M0 316H132L147 256L163 240L176 190L185 175L204 165L218 157' +
      'L195 150Q155 153 162 129L172 119L186 119Q220 99 231 61Q259 55 268 86' +
      'L277 101L295 101L307 87H418V418H0Z',
    face: 'M156 56H277V141L232 166L159 150Z',
    hands: 'M179 240L198 218L222 206L236 226L211 254ZM271 109L290 99L322 124L318 155L284 148Z',
    near: { x: 215, y: 118, rx: 21, ry: 19 },
    far: { x: 257, y: 109, rx: 17, ry: 19 },
    ear: { x: 180, y: 129 }
  },
  step: {
    ...knowledgeWalk,
    hands: 'M220 260L243 260L247 275L219 285Z'
  },
  stride: {
    ...knowledgeWalk,
    hands: 'M291 205L309 177L334 182L338 212L305 230ZM272 343L299 330L302 348L278 357Z'
  },
  read: {
    size: 402,
    cx: 215,
    cy: 120,
    unit: 1.9,
    keep:
      'M0 277H111L118 250L146 232L147 187L156 168L174 156L190 151L179 139' +
      'Q144 139 153 115L173 120L177 101Q202 92 211 60Q238 50 254 84L259 103' +
      'L270 104L267 129L255 136L275 139H402V402H0Z',
    face: 'M147 53H260V135L209 158L153 136Z',
    hands: 'M177 210L191 180L225 189L210 222L185 227ZM241 229L259 210L288 224L279 255L246 245Z',
    near: { x: 202, y: 120, rx: 19, ry: 17 },
    far: { x: 241, y: 116, rx: 15, ry: 17 },
    ear: { x: 165, y: 126 }
  },
  inspect: {
    size: 402,
    cx: 197,
    cy: 121,
    unit: 1.9,
    keep:
      'M0 278H97L117 257L146 235L148 226L146 211L142 188L151 168L166 156L177 150L159 136' +
      'Q130 139 137 118L156 121L161 103Q187 92 196 60Q227 51 240 87L247 101' +
      'L257 103L256 122L267 105H402V402H0Z',
    face: 'M132 54H244V139L193 158L134 137Z',
    hands: 'M208 246L247 229L269 244L261 265L226 263ZM254 132L270 103L301 110L306 130L278 154Z',
    near: { x: 184, y: 121, rx: 19, ry: 17 },
    far: { x: 225, y: 116, rx: 15, ry: 17 },
    ear: { x: 150, y: 126 }
  }
}
