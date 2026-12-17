/** Smooth-corner value that gives Apple's continuous corner. */
export const DEFAULT_CORNER_SMOOTHING = 0.6
/**
 * Apple's continuous corner runs 1.528665 radii along each edge. A superellipse
 * with extent 1.355 r and exponent 2.9 stays within a tenth of a point of the
 * native outline; both fall back to a circular arc as the radius approaches
 * half the short side, so capsules and circles keep true arcs.
 */
export const CORNER_EDGE_REACH = 0.528665
export const CORNER_EXTENT_GAIN = 0.355
export const CORNER_EXPONENT_GAIN = 0.9

export function sanitizeCornerRadius(radius: number) {
  return Number.isFinite(radius) ? Math.max(radius, 0) : 0
}

export function sanitizeCornerSmoothing(smoothing: number) {
  return Number.isFinite(smoothing) ? Math.min(Math.max(smoothing, 0), 1) : DEFAULT_CORNER_SMOOTHING
}

/** Extent and exponent of the superellipse corner that fits a rectangle, and the corner box its light direction fans out from. */
export function resolveCorner(halfWidth: number, halfHeight: number, cornerRadius: number, cornerSmoothing: number) {
  const limit = Math.min(halfWidth, halfHeight)
  const radius = Math.max(Math.min(cornerRadius, limit), 0.001)
  const amount = Math.min(
    sanitizeCornerSmoothing(cornerSmoothing) / DEFAULT_CORNER_SMOOTHING,
    Math.max(limit / radius - 1, 0) / CORNER_EDGE_REACH,
  )
  return {
    extent: radius * (1 + CORNER_EXTENT_GAIN * amount),
    exponent: 2 + CORNER_EXPONENT_GAIN * amount,
    reach: radius * (1 + CORNER_EDGE_REACH * amount),
  }
}
