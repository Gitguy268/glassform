/**
 * Displacement maps for the SVG refraction filter (Chromium renders
 * `backdrop-filter: url(#filter)`; Firefox and WebKit parse it but do not).
 * The idea comes from shuding/liquid-glass (MIT): encode a per-pixel offset in
 * the red/green channels and let feDisplacementMap move the backdrop. Here the
 * offset follows the same outline and lens as the GPU renderer, so the CSS tier
 * bends light the same way at the edges.
 */
import { CORNER_EXPONENT_GAIN, CORNER_EXTENT_GAIN, CORNER_REACH_GAIN, resolveCorner } from '@glassform/core'

/** Shape and optics used to build one map. */
export type DisplacementMapOptions = {
  width: number
  height: number
  cornerRadius: number
  /** 0 = circular corners, 0.6 = iOS-like squircle. */
  cornerSmoothing: number
  /** Width of the refracting rim in CSS pixels. */
  bezelWidth: number
  /** Native lens instead of the convex bezel; the value turns its direction towards the centre (0 or 0.5). */
  nativeFan?: number
  /** Device pixel ratio of the generated image (1 keeps it cheap). */
  scale?: number
}

/** Signed distance to a (smoothed) rounded rectangle centred on the origin. */
export function roundedRectDistance(
  x: number,
  y: number,
  halfWidth: number,
  halfHeight: number,
  radius: number,
  smoothing: number,
) {
  const corner = resolveCorner(halfWidth, halfHeight, radius, smoothing)
  const edgeX = Math.abs(x) - halfWidth
  const edgeY = Math.abs(y) - halfHeight
  const extentX = corner.radius * (1 + CORNER_EXTENT_GAIN * corner.smoothingX)
  const extentY = corner.radius * (1 + CORNER_EXTENT_GAIN * corner.smoothingY)
  const ax = (edgeX + extentX) / extentX
  const ay = (edgeY + extentY) / extentY
  if (Math.min(ax, ay) <= 0) {
    return Math.max(edgeX, edgeY)
  }
  // First-order distance, exact for arcs and within a pixel near smoothed corners.
  const px = 2 + CORNER_EXPONENT_GAIN * corner.smoothingX
  const py = 2 + CORNER_EXPONENT_GAIN * corner.smoothingY
  const mean = (px + py) / 2
  const sum = ax ** px + ay ** py
  const f = sum ** (1 / mean)
  const slope = (f / (mean * sum)) * Math.hypot((px * ax ** (px - 1)) / extentX, (py * ay ** (py - 1)) / extentY)
  return (f - 1) / slope
}

/** Direction the native lens bends along at a point (see roundRectNormal in core's shaders.ts). */
function nativeNormal(x: number, y: number, halfWidth: number, halfHeight: number, radius: number, smoothing: number, fan: number) {
  const corner = resolveCorner(halfWidth, halfHeight, radius, smoothing)
  const reach = corner.radius * (1 + CORNER_REACH_GAIN * Math.min(corner.smoothingX, corner.smoothingY))
  const qx = Math.abs(x) - halfWidth + reach
  const qy = Math.abs(y) - halfHeight + reach
  const length = Math.hypot(qx, qy) || 1
  const [nx, ny] = Math.min(qx, qy) > 0 ? [qx / length, qy / length] : qx >= qy ? [1, 0] : [0, 1]
  const vx = (x < 0 ? -nx : nx) * (1 - fan) + (x / halfWidth) * fan
  const vy = (y < 0 ? -ny : ny) * (1 - fan) + (y / halfHeight) * fan
  const size = Math.hypot(vx, vy) || 1
  return [vx / size, vy / size]
}

/** Slope of the convex squircle bezel at progress `t` (0 = edge, 1 = flat). */
export function bezelSlope(t: number) {
  const u = 1 - Math.min(Math.max(t, 0), 1)
  const inside = Math.max(1 - u ** 4, 1e-4)
  return Math.min((2 * u ** 3) / Math.sqrt(inside), Math.tan(1.4835298))
}

/**
 * Builds RGBA pixels where R/G = 0.5 + offset (x/y) normalised to [-1, 1].
 * Offsets point inward, matching the GPU renderer's refraction. Returns the
 * pixels and the largest |slope| so callers can scale the filter.
 */
export function buildDisplacementPixels(options: DisplacementMapOptions) {
  const scale = options.scale ?? 1
  const width = Math.max(1, Math.round(options.width * scale))
  const height = Math.max(1, Math.round(options.height * scale))
  const halfWidth = options.width / 2
  const halfHeight = options.height / 2
  const bezel = Math.max(options.bezelWidth, 1)
  const data = new Uint8ClampedArray(width * height * 4)
  const vectors = new Float32Array(width * height * 2)
  let maxOffset = 1e-4

  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const x = (px + 0.5) / scale - halfWidth
      const y = (py + 0.5) / scale - halfHeight
      const d = roundedRectDistance(x, y, halfWidth, halfHeight, options.cornerRadius, options.cornerSmoothing)
      let ox = 0
      let oy = 0
      if (d < 0) {
        const inward = -d
        if (inward < bezel && options.nativeFan !== undefined) {
          const u = 1 - inward / bezel
          const bend = 1 - Math.sqrt(1 - u * u)
          const [nx, ny] = nativeNormal(x, y, halfWidth, halfHeight, options.cornerRadius, options.cornerSmoothing, options.nativeFan)
          ox = -nx * bend
          oy = -ny * bend
        } else if (inward < bezel) {
          const e = 0.5
          const gx = roundedRectDistance(x + e, y, halfWidth, halfHeight, options.cornerRadius, options.cornerSmoothing) -
            roundedRectDistance(x - e, y, halfWidth, halfHeight, options.cornerRadius, options.cornerSmoothing)
          const gy = roundedRectDistance(x, y + e, halfWidth, halfHeight, options.cornerRadius, options.cornerSmoothing) -
            roundedRectDistance(x, y - e, halfWidth, halfHeight, options.cornerRadius, options.cornerSmoothing)
          const length = Math.hypot(gx, gy) || 1
          const slope = bezelSlope(inward / bezel)
          // Sample from further inside the shape, like the GPU path's refracted
          // ray (refract() bends the view ray against the outward normal).
          ox = -(gx / length) * slope
          oy = -(gy / length) * slope
        }
      }
      const index = py * width + px
      vectors[index * 2] = ox
      vectors[index * 2 + 1] = oy
      maxOffset = Math.max(maxOffset, Math.abs(ox), Math.abs(oy))
    }
  }

  for (let index = 0; index < width * height; index += 1) {
    data[index * 4] = Math.round(127.5 + (vectors[index * 2] / maxOffset) * 127.5)
    data[index * 4 + 1] = Math.round(127.5 + (vectors[index * 2 + 1] / maxOffset) * 127.5)
    data[index * 4 + 2] = 128
    data[index * 4 + 3] = 255
  }

  return { width, height, data, maxSlope: maxOffset }
}

/** Renders a displacement map to a PNG data URL (browser only). */
export function displacementMapUrl(options: DisplacementMapOptions) {
  const { width, height, data } = buildDisplacementPixels(options)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) {
    return ''
  }
  context.putImageData(new ImageData(data, width, height), 0, 0)
  return canvas.toDataURL('image/png')
}
