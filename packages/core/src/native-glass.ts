import type { RgbaColor } from './types'

/**
 * The glass recipe macOS uses, measured on macOS 27.2 from active windows
 * (fidelity/native). Light and dark clear glass are identical, so there are
 * three recipes. `null` on a Container selects the hand-tunable lens instead.
 */
export type GlassOptics = 'regular-light' | 'regular-dark' | 'clear'

const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1)

/** Values that depend on the recipe but not on the shape. */
type NativeRecipe = {
  /** Lens strength and depth per point of the shape's short side. */
  amountPerSize: number
  heightPerSize: number
  /** Blur radius of the softer layer mixed into the sharp one on large shapes; 0 reuses the backdrop blur. */
  bodyBlur: number
  bodyMix: number
  /** Wide blur blended with lighten (1), darken (-1) or left out (0). */
  extend: number
  /** White laid over the face, and the saturation macOS puts back after it. */
  fill: number
  chromaBoost: number
  /** Luma compression: (1 - faceMaxLuma) * capGain, with faceMaxLuma falling by capDrop from 64 to 104 pt. */
  capGain: number
  capDrop: number
  /** Share of a 55 pt blur that large shapes take up. */
  spill: number
  /** Face change on large shapes: a + b * luma + c * luma^2, and the gain in chroma. */
  lift: readonly [number, number, number, number]
  /** Rim colour matrix: gain * face + luma * L + offset. */
  rim: readonly [number, number, number]
  /** Share of an outward refraction in the last point before the edge. */
  outer: number
  /** Rim line strength, and the glow inside it: depth in points, cut-off and spread along the edge. */
  lineGain: number
  glowDepth: number
  glowFloor: number
  glowSpread: number
  /** Dark hairline around the edge: share left where the rim light is strongest, then colour = backdrop * (1 - fade) - depth. */
  hairlineBase: number
  hairlineFade: number
  hairlineDepth: number
  /** Soft inner ring shadow, and the drop shadow's opacity (base, growth from 64 to 160 pt). */
  ring: number
  shadowBase: number
  shadowGrowth: number
}

const REGULAR = {
  amountPerSize: 0.5,
  heightPerSize: 0.25,
  bodyBlur: 9,
  rim: [1.1757, -0.2645, 0.147],
  ring: 0.02,
  shadowBase: 0.04,
} as const

export const NATIVE_RECIPES: Record<GlassOptics, NativeRecipe> = {
  'regular-light': {
    ...REGULAR,
    extend: 1,
    fill: 0.2,
    chromaBoost: 1.6,
    capGain: 0.66,
    capDrop: 0,
    bodyMix: 0.1,
    spill: 0.232,
    lift: [-0.215, 0.614, -0.376, 0.033],
    outer: 0.85,
    lineGain: 0.99,
    glowDepth: 1.88,
    glowFloor: 0,
    glowSpread: 1.92,
    hairlineBase: 0.29,
    hairlineFade: 0.08,
    hairlineDepth: 0.206,
    shadowGrowth: 0.36,
  },
  'regular-dark': {
    ...REGULAR,
    extend: -1,
    fill: 0,
    chromaBoost: 1,
    bodyMix: 0.076,
    capGain: 0.88,
    capDrop: 0.25,
    spill: 0.123,
    lift: [0.0166, -0.154, 0.214, 0.008],
    outer: 0.88,
    lineGain: 1.08,
    glowDepth: 2.56,
    glowFloor: 0.03,
    glowSpread: 1.77,
    hairlineBase: 0,
    hairlineFade: 0.5,
    hairlineDepth: 0.076,
    shadowGrowth: 0.56,
  },
  clear: {
    amountPerSize: 0.65,
    heightPerSize: 0.36,
    bodyBlur: 0,
    bodyMix: 0.5,
    extend: 0,
    fill: 0,
    chromaBoost: 1,
    capGain: 0,
    capDrop: 0,
    spill: 0,
    lift: [0, 0, 0, 0],
    rim: [1.3333, -0.0675, 0.2],
    outer: 0.02,
    lineGain: 1.135,
    glowDepth: 2.34,
    glowFloor: 0.017,
    glowSpread: 1.89,
    hairlineBase: 0,
    hairlineFade: 0.045,
    hairlineDepth: 0.24,
    ring: 0,
    shadowBase: 0,
    shadowGrowth: 0,
  },
}

/**
 * Numbers of the drawing steps that are the same for every recipe. The WGSL and
 * GLSL shaders and the ports in other languages are generated from these.
 */
export const NATIVE_SHADING = {
  /** Side of the four-tap blur of the sharp layer, and the spill's Gaussian sigma, in points. */
  sharpBlur: 0.25,
  spillSigma: 55,
  /** Share of the lighten/darken result, then of the wide blur itself. */
  extendShare: 0.88,
  wideShare: 0.488,
  capPower: 1.12,
  /** Inner ring shadow: how far it is lowered, and its falloff (2 sigma squared). */
  ringOffset: 10,
  ringFalloff: 38,
  /** Rim line: width in points and falloff along the edge. */
  lineWidth: 0.75,
  linePower: 1.5,
  /** Dark hairline outside the edge: spread along the edge and width in points. */
  hairlineSpread: 0.77,
  hairlineWidth: 0.5,
} as const

/** `sharpBlur` as `SHARP_BLUR`, declared for one shader language. */
export function shadingConstants(language: 'wgsl' | 'glsl') {
  return Object.entries(NATIVE_SHADING).map(([key, value]) => {
    const name = key.replace(/[A-Z]/g, '_$&').toUpperCase()
    const number = Number.isInteger(value) ? `${value}.0` : String(value)
    return language === 'wgsl' ? `const ${name}: f32 = ${number};` : `const float ${name} = ${number};`
  }).join('\n')
}

/** Container fields the size laws read. */
export type NativeLimits = {
  /** Largest lens strength in points (60 on macOS). */
  thickness: number
  /** Largest lens depth in points (20 on macOS). */
  bezelWidth: number
  displacementFactor: number
  faceMaxLuma: number
}

/**
 * Size laws: lens strength and depth in points, growth 0..1, luma cap strength, direction fan.
 * `size` is the short side. Shapes in one container share these: the lens
 * follows the smallest shape, brightness and spill the largest.
 */
export function nativeShapeOptics(optics: GlassOptics, size: number, limits: NativeLimits, smallest = size) {
  const recipe = NATIVE_RECIPES[optics]
  const maxLuma = limits.faceMaxLuma - recipe.capDrop * clamp01((size - 64) / 40)
  return {
    amount: Math.min(recipe.amountPerSize * smallest, limits.thickness) * limits.displacementFactor,
    height: Math.min(recipe.heightPerSize * smallest, limits.bezelWidth),
    growth: recipe.extend === 0 ? 0 : clamp01((size - 64) / 96),
    cap: Math.max(1 - maxLuma, 0) * recipe.capGain,
    /** How far the lens and light direction turns from the edge normal to the line from the centre. */
    fan: recipe.extend !== 0 && size > 64 ? 0.5 : 0,
    /** Strength of the outward refraction at the edge, in points. */
    outerReach: Math.max(smallest / 4, 16),
  }
}

/**
 * How glass recolours its backdrop: face = level(luma) + chroma(luma) * (colour - luma).
 * `black` and `white` are the closest straight line, for renderers without curves.
 */
export function nativeFace(
  optics: GlassOptics,
  size: number,
  face: { saturation: number; whiteLevel: number; blackLevel: number; faceMaxLuma: number },
) {
  const { fill, chromaBoost, lift } = NATIVE_RECIPES[optics]
  const limits = { thickness: 0, bezelWidth: 0, displacementFactor: 0, faceMaxLuma: face.faceMaxLuma }
  const { cap, growth } = nativeShapeOptics(optics, size, limits)
  const range = face.whiteLevel - face.blackLevel
  const keep = (luma: number) => 1 - cap * luma ** NATIVE_SHADING.capPower
  const level = (luma: number) => {
    const curve = (face.blackLevel + luma * range) * keep(luma)
    const filled = curve + fill * (1 - curve)
    return filled + growth * (lift[0] + (lift[1] + lift[2] * filled) * filled)
  }
  const chroma = (luma: number) =>
    face.saturation * range * (1 - fill) * chromaBoost * keep(luma) * (1 + growth * lift[3])
  const samples = Array.from({ length: 11 }, (_, index) => index / 10)
  const mean = samples.reduce((sum, luma) => sum + level(luma), 0) / 11
  const slope = samples.reduce((sum, luma) => sum + (luma - 0.5) * (level(luma) - mean), 0) / 1.1
  return { level, chroma, black: mean - slope / 2, white: mean + slope / 2 }
}

// What macOS maps black (…Black) and white (…White) glass to under a tint, for
// hue 0: the largest and smallest channel, in thousandths. Rows are HSV
// saturation 1/8..1, columns HSV value 0.5..1 in steps of 1/8. Sampled from the
// vibrantColorMatrix filter; regular light and clear map white to the tint itself.
export const NATIVE_TINT = {
  lightBlackMax: [[270, 349, 457, 636, 1000], [275, 354, 481, 688, 1000], [279, 350, 483, 688, 1000], [283, 352, 468, 662, 990], [288, 358, 442, 620, 892], [292, 363, 436, 567, 795], [297, 369, 443, 517, 697], [301, 374, 449, 525, 600]],
  lightBlackMin: [[228, 270, 286, 232, -111], [190, 225, 212, 122, -132], [153, 188, 163, 64, -110], [115, 144, 128, 33, -89], [78, 97, 104, 18, -66], [40, 50, 60, 12, -44], [2, 3, 4, 4, -22], [0, 0, 0, 0, 0]],
  darkBlackMax: [[490, 611, 735, 861, 1000], [490, 613, 738, 865, 1000], [491, 615, 741, 868, 1001], [491, 613, 743, 871, 1002], [492, 611, 745, 873, 1003], [492, 611, 739, 874, 1004], [492, 612, 735, 873, 1005], [493, 612, 735, 859, 1006]],
  darkBlackMin: [[427, 529, 634, 738, 843], [366, 454, 539, 626, 705], [305, 375, 448, 516, 582], [243, 301, 354, 410, 462], [181, 227, 261, 301, 339], [120, 150, 175, 192, 216], [58, 73, 87, 87, 93], [-3, -4, -5, -6, -31]],
  darkWhiteMax: [[567, 696, 830, 953, 1052], [568, 683, 811, 927, 999], [566, 671, 796, 909, 992], [563, 686, 783, 896, 988], [561, 697, 772, 885, 983], [558, 694, 808, 876, 978], [556, 691, 830, 882, 973], [554, 688, 826, 964, 968]],
  darkWhiteMin: [[507, 638, 773, 918, 1000], [435, 566, 684, 819, 997], [366, 488, 596, 712, 861], [296, 384, 502, 604, 727], [227, 284, 405, 489, 589], [158, 197, 262, 374, 450], [89, 111, 133, 242, 312], [20, 24, 29, 34, 174]],
}

function tintLookup(table: number[][], saturation: number, value: number) {
  const column = (Math.max(value, 0.5) - 0.5) * 8
  const c = Math.min(Math.floor(column), 3)
  const at = (row: number) => table[row][c] + (table[row][c + 1] - table[row][c]) * (column - c)
  const position = Math.max(saturation * 8 - 1, 0)
  const r = Math.min(Math.floor(position), 6)
  return ((at(r) + (at(r + 1) - at(r)) * (position - r)) / 1000) * Math.min(value * 2, 1)
}

/**
 * The colour matrix macOS builds from a tint: `slope * luma + offset` per
 * channel (or `slope * channel + offset` for greys), mixed in by the tint's alpha.
 */
export function nativeTintMatrix(tint: RgbaColor, optics: GlassOptics) {
  const channels = [tint.r, tint.g, tint.b]
  const max = Math.max(...channels)
  const min = Math.min(...channels)
  if (max - min < 1 / 512) {
    const offset = -0.25 + 1.1765 * max + 0.011 * max * max
    return { slope: [0.3125, 0.3125, 0.3125], offset: [offset, offset, offset], perChannel: 1 }
  }
  const saturation = (max - min) / max
  const ends = (high: number[][], low: number[][], half: number) => {
    const hi = tintLookup(high, saturation, max)
    const lo = tintLookup(low, saturation, max)
    return channels.map((channel) => {
      const f = (channel - min) / (max - min)
      return lo + (hi - lo) * f + (half - (hi + lo) / 2) * 4 * f * (1 - f)
    })
  }
  const dark = optics === 'regular-dark'
  const black = dark
    ? ends(NATIVE_TINT.darkBlackMax, NATIVE_TINT.darkBlackMin, max * (0.985 - 0.495 * saturation))
    : ends(NATIVE_TINT.lightBlackMax, NATIVE_TINT.lightBlackMin, max * (0.53 - 0.264 * saturation))
  const white = dark
    ? ends(NATIVE_TINT.darkWhiteMax, NATIVE_TINT.darkWhiteMin, max * (1.14 - 0.568 * saturation))
    : channels
  return { slope: white.map((w, i) => w - black[i]), offset: black, perChannel: 0 }
}
