/** Smooth-corner value that gives Apple's continuous corner. */
export const DEFAULT_CORNER_SMOOTHING = 0.6
/**
 * Apple's continuous corner runs up to 1.528665 radii along an edge, as far as
 * that edge has room. Each axis is smoothed on its own, so a capsule's ends ease
 * into the long sides and a circle stays a circle. The corner is drawn as
 * |x/ex|^px + |y/ey|^py = 1, with each extent and exponent growing with the
 * axis' smoothing; that stays within half a point of the native outline.
 */
export const CORNER_REACH_GAIN = 0.528665
export const CORNER_EXTENT_GAIN = 0.3
export const CORNER_EXPONENT_GAIN = 0.75

export function sanitizeCornerRadius(radius: number) {
  return Number.isFinite(radius) ? Math.max(radius, 0) : 0
}

export function sanitizeCornerSmoothing(smoothing: number) {
  return Number.isFinite(smoothing) ? Math.min(Math.max(smoothing, 0), 1) : DEFAULT_CORNER_SMOOTHING
}

/** Radius that fits a rectangle, and how far each axis is smoothed (0 = arc, 1 = Apple's continuous corner). */
export function resolveCorner(halfWidth: number, halfHeight: number, cornerRadius: number, cornerSmoothing: number) {
  const radius = Math.max(Math.min(cornerRadius, halfWidth, halfHeight), 0.001)
  const amount = (half: number) =>
    Math.min(
      sanitizeCornerSmoothing(cornerSmoothing) / DEFAULT_CORNER_SMOOTHING,
      Math.max(half / radius - 1, 0) / CORNER_REACH_GAIN,
    )
  return { radius, smoothingX: amount(halfWidth), smoothingY: amount(halfHeight) }
}
