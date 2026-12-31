import { NATIVE_RECIPES, NATIVE_SHADING, nativeFace, nativeShapeOptics, nativeTintMatrix, type GlassOptics, type MaterialParameters } from '@glassform/core'

const LUMA = [0.2126, 0.7152, 0.0722]
// Blur radii in @glassform/core are about 2.2 standard deviations.
const SIGMA_PER_RADIUS = 0.45
const CURVE_STEPS = 32
// Lands on a whole 8-bit level.
const OFFSET = 128 / 255

/** Everything the CSS tier needs to draw one surface with the native recipe. */
export function nativeLook(material: MaterialParameters & { optics: GlassOptics }, width: number, height: number, radius: number) {
  const size = Math.min(width, height)
  const recipe = NATIVE_RECIPES[material.optics]
  const lens = nativeShapeOptics(material.optics, size, material)
  const face = nativeFace(material.optics, size, material)
  const tint = nativeTintMatrix(material.tint, material.optics)
  const slope = face.white - face.black
  const amount = material.tint.a

  // The tint as a 4x5 colour matrix.
  const tintMatrix = [0, 1, 2].flatMap((row) => {
    const own = 1 - amount + (tint.perChannel ? amount * tint.slope[row] : 0)
    const luma = tint.perChannel ? 0 : amount * tint.slope[row]
    return [...LUMA.map((weight, column) => (column === row ? own : 0) + luma * weight), 0, amount * tint.offset[row]]
  })

  // Typical tinted face, for browsers that can only lay a flat colour over it.
  const middle = face.black + 0.5 * slope
  const tintColor = {
    r: tint.slope[0] * middle + tint.offset[0],
    g: tint.slope[1] * middle + tint.offset[1],
    b: tint.slope[2] * middle + tint.offset[2],
    a: amount,
  }

  // White that lifts a mid-tone face as much as the native rim matrix does.
  const lit = middle * (recipe.rim[0] + recipe.rim[1]) + recipe.rim[2]
  const rim = Math.min(Math.max((lit - middle) / Math.max(1 - middle, 0.05), 0), 1)

  return {
    amount: lens.amount,
    height: lens.height,
    fan: lens.fan,
    wideSigma: material.blur * SIGMA_PER_RADIUS,
    bodySigma: recipe.bodyBlur * SIGMA_PER_RADIUS * lens.growth,
    extend: recipe.extend,
    bodyMix: recipe.bodyMix,
    spill: recipe.spill * lens.growth,
    face,
    tintMatrix: amount > 0 ? [...tintMatrix, 0, 0, 0, 1, 0] : null,
    tintColor,
    rim,
    rimStops: rimStops(radius),
    shadowAlpha: material.shadowColor.a * (recipe.shadowBase + recipe.shadowGrowth * lens.growth),
    shadowBlur: (material.shadowBlur * (1 + 5 * lens.growth)) / 6,
  }
}

/** Rim strength at distances (px) below the top edge: full on flat edges, gone where the edge turns vertical. */
function rimStops(radius: number) {
  return [0, 0.1, 0.3, 0.6, 1].map((t) => [radius * t, (1 - Math.acos(1 - t) / (Math.PI / 2)) ** NATIVE_SHADING.linePower] as const)
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** Fills an SVG filter with the native recipe: lens, backdrop layers and face colour. `map` holds the lens offsets. */
export function writeNativeFilter(filter: SVGFilterElement, look: ReturnType<typeof nativeLook>, mapUrl: string, width: number, height: number) {
  const add = (name: string, attributes: Record<string, string | number>) => {
    const node = document.createElementNS(SVG_NS, name)
    for (const [key, value] of Object.entries(attributes)) {
      node.setAttribute(key, String(value))
    }
    filter.append(node)
  }
  const mix = (a: string, b: string, share: number, result: string) =>
    add('feComposite', { operator: 'arithmetic', in: a, in2: b, k1: 0, k2: share, k3: 1 - share, k4: 0, result })
  // Blurs fade out at the filter's edges; resetting alpha turns that into a weighted average.
  const blur = (input: string, sigma: number, result: string) => {
    add('feGaussianBlur', { in: input, stdDeviation: sigma.toFixed(2), result: `${result}-soft` })
    add('feColorMatrix', { in: `${result}-soft`, values: '1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 0 1', result })
  }
  filter.replaceChildren()
  add('feImage', { href: mapUrl, x: 0, y: 0, width, height, preserveAspectRatio: 'none', result: 'map' })
  add('feDisplacementMap', {
    in: 'SourceGraphic', in2: 'map', scale: (2 * look.amount).toFixed(2), xChannelSelector: 'R', yChannelSelector: 'G', result: 'near',
  })
  if (look.extend === 0) {
    blur('near', look.wideSigma, 'wide')
  } else {
    if (look.bodySigma > 0) {
      blur('near', look.bodySigma, 'body')
    }
    const near = look.bodySigma > 0 ? 'body' : 'near'
    blur('SourceGraphic', look.wideSigma, 'wide')
    add('feBlend', { mode: look.extend > 0 ? 'lighten' : 'darken', in: near, in2: 'wide', result: 'extended' })
    mix('extended', near, NATIVE_SHADING.extendShare, 'near')
  }
  mix('near', 'wide', look.extend === 0 ? 1 - look.bodyMix : 1 - NATIVE_SHADING.wideShare, 'backdrop')
  if (look.spill > 0) {
    blur('SourceGraphic', NATIVE_SHADING.spillSigma, 'far')
    mix('far', 'backdrop', look.spill, 'backdrop')
  }

  // face = gain * colour * chroma(luma) + (level(luma) - luma * chroma(luma)), with
  // both curves as lookup tables; the second is stored with an offset.
  const { level, chroma } = look.face
  const gain = Math.max(chroma(0), 1)
  const curve = (value: (luma: number) => number, result: string) => {
    add('feComponentTransfer', { in: 'luma', result })
    const table = Array.from({ length: CURVE_STEPS + 1 }, (_, step) => value(step / CURVE_STEPS).toFixed(4)).join(' ')
    for (const channel of ['R', 'G', 'B']) {
      const transfer = document.createElementNS(SVG_NS, `feFunc${channel}`)
      transfer.setAttribute('type', 'table')
      transfer.setAttribute('tableValues', table)
      filter.lastElementChild?.append(transfer)
    }
  }
  add('feColorMatrix', { in: 'backdrop', values: `${`${LUMA.join(' ')} 0 0 `.repeat(3)}0 0 0 1 0`, result: 'luma' })
  curve((luma) => chroma(luma) / gain, 'chroma')
  curve((luma) => level(luma) - luma * chroma(luma) + OFFSET, 'level')
  add('feComposite', { operator: 'arithmetic', in: 'backdrop', in2: 'chroma', k1: gain.toFixed(4), k2: 0, k3: 0, k4: 0, result: 'colour' })
  add('feComposite', { operator: 'arithmetic', in: 'colour', in2: 'level', k1: 0, k2: 1, k3: 1, k4: -OFFSET, result: 'face' })
  if (look.tintMatrix) {
    add('feColorMatrix', { in: 'face', values: look.tintMatrix.map((value) => value.toFixed(4)).join(' ') })
  }
}
