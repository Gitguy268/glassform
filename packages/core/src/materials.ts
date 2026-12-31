import type { ContainerInit } from './scene'
import type { RgbaColor } from './types'

/** Glass variants, named after SwiftUI's `Glass.regular`, `.clear` and `.identity`. */
export type GlassVariant = 'regular' | 'clear' | 'identity'

/** Light or dark system appearance. */
export type GlassAppearance = 'light' | 'dark'

/** A SwiftUI-style glass description. */
export type GlassMaterial = {
  variant?: GlassVariant
  /** Tint colour (`'#0a84ff'`, `'#34c75980'` or an RGBA object), like `Glass.tint(_:)`. */
  tint?: string | RgbaColor | null
  appearance?: GlassAppearance
}

/** Parameters a material sets on a Container. */
export type MaterialParameters = Required<
  Pick<
    ContainerInit,
    | 'blur'
    | 'bezelWidth'
    | 'thickness'
    | 'displacementFactor'
    | 'displacementBlur'
    | 'ior'
    | 'dispersion'
    | 'surfaceProfile'
    | 'lightDirection'
    | 'specularStrength'
    | 'specularWidth'
    | 'specularFalloff'
    | 'oppositeSpecularStrength'
    | 'specularSharpness'
    | 'specularOpacity'
    | 'reflectionOffset'
    | 'tint'
    | 'shadowColor'
    | 'shadowOffsetX'
    | 'shadowOffsetY'
    | 'shadowBlur'
    | 'shadowSpread'
    | 'saturation'
    | 'whiteLevel'
    | 'blackLevel'
    | 'keyLightAmount'
    | 'keyLightAngle'
    | 'keyLightSpread'
    | 'keyLightHeight'
    | 'keyLightColorBias'
    | 'faceMaxLuma'
    | 'adaptiveBezel'
    | 'optics'
  >
>

/**
 * Presets for the native recipe (native-glass.ts). Face levels, saturation and
 * luma caps are the ones macOS 27.2 puts in its `glassBackground` filter (except clear
 * saturation, 1.06 there); the rest was measured from active windows, see docs/PROGRESS.md.
 */
const BASE: MaterialParameters = {
  // Radii here are about 2.2 sigma: the wide layer of regular glass is a 15 pt Gaussian.
  blur: 32,
  bezelWidth: 20,
  thickness: 60,
  displacementFactor: 1,
  dispersion: 0,
  optics: 'regular-light',
  tint: { r: 1, g: 1, b: 1, a: 0 },
  saturation: 1.2,
  whiteLevel: 1.03,
  blackLevel: 0.4,
  faceMaxLuma: 0.94,
  specularOpacity: 1,
  keyLightAmount: 0.582,
  // Full strength is reached at 160 pt; small controls get a tenth of it.
  shadowColor: { r: 0, g: 0, b: 0, a: 0.3 },
  shadowOffsetX: 0,
  shadowOffsetY: 8,
  shadowBlur: 53,
  shadowSpread: 0,
  // Only used when `optics` is set to null.
  displacementBlur: 2,
  ior: 1.5,
  surfaceProfile: 'convex',
  lightDirection: -Math.PI / 4,
  specularStrength: 1,
  specularWidth: 1.5,
  specularFalloff: 1,
  oppositeSpecularStrength: 0.6,
  specularSharpness: 2,
  reflectionOffset: 12,
  adaptiveBezel: true,
  keyLightAngle: Math.PI / 2,
  keyLightSpread: (Math.PI * 2) / 3,
  keyLightHeight: 0.5,
  keyLightColorBias: -0.1875,
}

type PresetKey = `${GlassVariant}-${GlassAppearance}`

const IDENTITY: Partial<MaterialParameters> = {
  optics: null,
  blur: 0,
  thickness: 0,
  displacementFactor: 0,
  saturation: 1,
  whiteLevel: 1,
  blackLevel: 0,
  faceMaxLuma: 1,
  keyLightAmount: 0,
  specularOpacity: 0,
  specularStrength: 0,
  oppositeSpecularStrength: 0,
  shadowColor: { r: 0, g: 0, b: 0, a: 0 },
}

// SwiftUI draws clear glass the same way in light and dark mode.
const CLEAR: MaterialParameters = {
  ...BASE,
  blur: 4.8,
  optics: 'clear',
  saturation: 1.11,
  keyLightAmount: 0.46,
  whiteLevel: 1.08,
  blackLevel: 0.125,
  faceMaxLuma: 1,
  shadowColor: { r: 0, g: 0, b: 0, a: 0 },
}

/** Built-in presets per variant and appearance. */
export const DEFAULT_MATERIAL_PRESETS: Record<PresetKey, MaterialParameters> = {
  'regular-light': BASE,
  'regular-dark': {
    ...BASE,
    optics: 'regular-dark',
    keyLightAmount: 0.51,
    saturation: 1.3,
    whiteLevel: 1.125,
    blackLevel: 0.125,
    faceMaxLuma: 0.6,
  },
  'clear-light': CLEAR,
  'clear-dark': CLEAR,
  'identity-light': { ...BASE, ...IDENTITY } as MaterialParameters,
  'identity-dark': { ...BASE, ...IDENTITY } as MaterialParameters,
}

function mergePresets(presets: Partial<Record<string, Partial<MaterialParameters>>>) {
  const next = { ...DEFAULT_MATERIAL_PRESETS }
  for (const [key, value] of Object.entries(presets)) {
    if (key in next && value) {
      next[key as PresetKey] = { ...DEFAULT_MATERIAL_PRESETS[key as PresetKey], ...value }
    }
  }
  return next
}

let activePresets: Record<PresetKey, MaterialParameters> = DEFAULT_MATERIAL_PRESETS

/** Overrides the presets used by {@link resolveMaterial}; anything left out keeps its built-in value. */
export function setMaterialPresets(presets: Partial<Record<PresetKey, Partial<MaterialParameters>>>) {
  activePresets = mergePresets(presets)
}

/** The presets currently in use. */
export function getMaterialPresets() {
  return activePresets
}

/** Parses `#rgb`, `#rrggbb` or `#rrggbbaa` into a 0..1 RGBA colour. */
export function parseColor(color: string | RgbaColor): RgbaColor {
  if (typeof color !== 'string') {
    return { ...color }
  }
  let hex = color.trim().replace(/^#/, '')
  if (hex.length === 3 || hex.length === 4) {
    hex = hex.split('').map((c) => c + c).join('')
  }
  const value = Number.parseInt(hex, 16)
  if (Number.isNaN(value) || (hex.length !== 6 && hex.length !== 8)) {
    throw new Error(`Unsupported colour: ${color}`)
  }
  const has = hex.length === 8
  return {
    r: ((value >>> (has ? 24 : 16)) & 0xff) / 255,
    g: ((value >>> (has ? 16 : 8)) & 0xff) / 255,
    b: ((value >>> (has ? 8 : 0)) & 0xff) / 255,
    a: has ? (value & 0xff) / 255 : 1,
  }
}

/** Resolves a material description into Container parameters. */
export function resolveMaterial(material: GlassMaterial = {}): MaterialParameters {
  const variant = material.variant ?? 'regular'
  const appearance = material.appearance ?? 'light'
  const preset = activePresets[`${variant}-${appearance}`]
  if (!material.tint) {
    return { ...preset, tint: { ...preset.tint }, shadowColor: { ...preset.shadowColor } }
  }
  return {
    ...preset,
    tint: parseColor(material.tint),
    shadowColor: { ...preset.shadowColor },
  }
}
