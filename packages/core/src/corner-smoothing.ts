/** Smooth-corner value that gives Apple's continuous corner. */
export const DEFAULT_CORNER_SMOOTHING = 0.6
/**
 * Apple's continuous corner runs up to 1.528665 radii along an edge, as far as
 * that edge has room. Each axis is smoothed on its own, so a capsule's ends ease
 * into the long sides and a circle stays a circle. The corner is drawn as
 * |x/ex|^px + |y/ey|^py = 1, with each extent and exponent growing with the
 * axis' smoothing, and a little with both axes together (…_BOTH) or the other
 * one (…_OTHER). Fitted to SwiftUI's paths; within 0.7 % of the radius.
 */
export const CORNER_REACH_GAIN = 0.528665
export const CORNER_EXTENT_GAIN = 0.2
export const CORNER_EXTENT_BOTH = 0.055
export const CORNER_EXPONENT_GAIN = 0.552
export const CORNER_EXPONENT_BOTH = 0.151
export const CORNER_EXPONENT_OTHER = -0.056

export function sanitizeCornerRadius(radius: number) {
  return Number.isFinite(radius) ? Math.max(radius, 0) : 0
}

export function sanitizeCornerSmoothing(smoothing: number) {
  return Number.isFinite(smoothing) ? Math.min(Math.max(smoothing, 0), 1) : DEFAULT_CORNER_SMOOTHING
}

/** Radius that fits a rectangle, how far each axis is smoothed (0 = arc, 1 = Apple's continuous corner), and the curve's extents and exponents. */
export function resolveCorner(halfWidth: number, halfHeight: number, cornerRadius: number, cornerSmoothing: number) {
  const radius = Math.max(Math.min(cornerRadius, halfWidth, halfHeight), 0.001)
  const amount = (half: number) =>
    Math.min(
      sanitizeCornerSmoothing(cornerSmoothing) / DEFAULT_CORNER_SMOOTHING,
      Math.max(half / radius - 1, 0) / CORNER_REACH_GAIN,
    )
  const smoothingX = amount(halfWidth)
  const smoothingY = amount(halfHeight)
  const both = smoothingX * smoothingY
  const extent = (own: number) => radius * (1 + CORNER_EXTENT_GAIN * own + CORNER_EXTENT_BOTH * both)
  const exponent = (own: number, other: number) =>
    2 + CORNER_EXPONENT_GAIN * own + CORNER_EXPONENT_BOTH * both + CORNER_EXPONENT_OTHER * other
  return {
    radius,
    smoothingX,
    smoothingY,
    extentX: extent(smoothingX),
    extentY: extent(smoothingY),
    exponentX: exponent(smoothingX, smoothingY),
    exponentY: exponent(smoothingY, smoothingX),
  }
}

/** The curve's constants, declared for one shader language. */
export function cornerConstants(language: 'wgsl' | 'glsl') {
  return Object.entries({ CORNER_REACH_GAIN, CORNER_EXTENT_GAIN, CORNER_EXTENT_BOTH, CORNER_EXPONENT_GAIN, CORNER_EXPONENT_BOTH, CORNER_EXPONENT_OTHER })
    .map(([name, value]) => (language === 'wgsl' ? `const ${name}: f32 = ${value};` : `const float ${name} = ${value};`))
    .join('\n')
}
