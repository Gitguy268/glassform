import { resolveCorner, resolveMaterial, type GlassAppearance, type GlassOptics, type GlassVariant, type MaterialParameters, type RgbaColor } from '@glassform/core'
import { buildDisplacementPixels, displacementMapUrl } from './displacement'
import { nativeLook, writeNativeFilter } from './native'

export { buildDisplacementPixels, displacementMapUrl, roundedRectDistance, bezelSlope } from './displacement'
export type { DisplacementMapOptions } from './displacement'

/** How the CSS tier refracts the page behind the glass. */
export type CssRefraction = 'auto' | 'svg' | 'none'

/** Options for {@link glass}. */
export type CssGlassOptions = {
  variant?: GlassVariant
  tint?: string | RgbaColor | null
  /** `'auto'` follows `prefers-color-scheme`. */
  appearance?: GlassAppearance | 'auto'
  /** Corner radius in CSS pixels; `'auto'` reads the element's border-radius, `'capsule'` uses half the height. */
  cornerRadius?: number | 'auto' | 'capsule'
  /** 0 = circular corners, 0.6 = iOS-like squircle (default). */
  cornerSmoothing?: number
  /**
   * `'auto'` refracts with an SVG displacement filter where the browser renders
   * `backdrop-filter: url()` (Chromium) and uses blur only elsewhere.
   */
  refraction?: CssRefraction
  /** Pointer highlight and press bounce, like `Glass.interactive()`. */
  interactive?: boolean
  /** Overrides for individual material parameters. */
  params?: Partial<MaterialParameters>
}

/** Handle returned by {@link glass}. */
export type CssGlassHandle = {
  readonly element: HTMLElement
  /** Whether SVG refraction is active. */
  readonly refracting: boolean
  /** Changes some options and keeps the others. */
  update(options: CssGlassOptions): void
  /** Changes all options: the ones left out go back to their defaults. */
  replace(options: CssGlassOptions): void
  destroy(): void
}

let filterCounter = 0
let svgRoot: SVGSVGElement | null = null
const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * Whether `backdrop-filter: url(#svg)` actually renders. Every engine parses
 * it, but only Chromium applies it, and there is no way to detect rendering
 * from script, so this one check looks at the engine.
 */
export function supportsSvgBackdropFilter() {
  if (typeof navigator === 'undefined') {
    return false
  }
  const brands = (navigator as Navigator & { userAgentData?: { brands?: Array<{ brand: string }> } }).userAgentData?.brands
  if (brands?.some((b) => /Chromium|Google Chrome|Microsoft Edge|Brave|Opera/i.test(b.brand))) {
    return true
  }
  return /\bChrom(e|ium)\//.test(navigator.userAgent) && !/\bEdge\//.test(navigator.userAgent)
}

function ensureSvgRoot() {
  if (svgRoot?.isConnected) {
    return svgRoot
  }
  svgRoot = document.createElementNS(SVG_NS, 'svg')
  svgRoot.setAttribute('aria-hidden', 'true')
  svgRoot.setAttribute('width', '0')
  svgRoot.setAttribute('height', '0')
  svgRoot.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none'
  document.body.append(svgRoot)
  return svgRoot
}

function cssColor(color: RgbaColor) {
  return `rgba(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)}, ${color.a.toFixed(3)})`
}

/**
 * Converts the face level remap (black + x * (white - black)) into CSS
 * `contrast(c) brightness(k)`, which computes k * ((x - 0.5) * c + 0.5).
 */
export function levelsToCss(whiteLevel: number, blackLevel: number) {
  const k = whiteLevel + blackLevel
  const c = k > 0 ? (whiteLevel - blackLevel) / k : 1
  return { contrast: c, brightness: k }
}

const POINTER_GLOW =
  'radial-gradient(circle at var(--glassform-x, 50%) var(--glassform-y, 50%), ' +
  'rgba(255,255,255,var(--glassform-glow, 0)) 0%, rgba(255,255,255,0) 60%)'

/** Apple's continuous corner where `corner-shape` exists, a plain arc elsewhere. */
function cornerStyle(width: number, height: number, cornerRadius: number, smoothing: number) {
  const { smoothingX, smoothingY, extentX, extentY, exponentX, exponentY } = resolveCorner(width / 2, height / 2, cornerRadius, smoothing)
  // CSS has one exponent for both axes, so capsule ends are closer as plain arcs.
  if (Math.min(smoothingX, smoothingY) === 0 || !globalThis.CSS?.supports?.('corner-shape', 'superellipse(1.5)')) {
    return { borderRadius: `${cornerRadius}px`, cornerShape: '' }
  }
  return {
    borderRadius: `${extentX.toFixed(2)}px / ${extentY.toFixed(2)}px`,
    cornerShape: `superellipse(${Math.log2((exponentX + exponentY) / 2).toFixed(3)})`,
  }
}

function resolveAppearance(appearance: CssGlassOptions['appearance']): GlassAppearance {
  if (appearance === 'light' || appearance === 'dark') {
    return appearance
  }
  return prefers('(prefers-color-scheme: dark)') ? 'dark' : 'light'
}

const REDUCED_TRANSPARENCY = '(prefers-reduced-transparency: reduce)'

function prefers(query: string) {
  return typeof matchMedia === 'function' && matchMedia(query).matches
}

function makeLayer(name: string) {
  const layer = document.createElement('span')
  layer.dataset.glassformLayer = name
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText =
    'position:absolute;inset:0;border-radius:inherit;corner-shape:inherit;pointer-events:none;box-sizing:border-box;z-index:-1'
  return layer
}

/**
 * Turns an element into liquid glass over whatever page content is behind
 * it, in every browser. Returns a handle to update or remove the effect.
 */
export function glass(element: HTMLElement, options: CssGlassOptions = {}): CssGlassHandle {
  let current: CssGlassOptions = { ...options }
  const id = `glassform-refract-${++filterCounter}`
  const previous = {
    position: element.style.position,
    zIndex: element.style.zIndex,
    boxShadow: element.style.boxShadow,
    transition: element.style.transition,
    transform: element.style.transform,
    borderRadius: element.style.borderRadius,
  }
  if (getComputedStyle(element).position === 'static') {
    element.style.position = 'relative'
  }
  // A stacking context keeps the z-index:-1 layers under the content. WebKit
  // and Firefox treat isolation:isolate as a backdrop root (the blur would see
  // nothing), but z-index on a positioned box is not one.
  if (getComputedStyle(element).zIndex === 'auto') {
    element.style.zIndex = '0'
  }
  element.dataset.glassform = ''

  const backdrop = makeLayer('backdrop')
  const tint = makeLayer('tint')
  const rim = makeLayer('rim')
  const light = makeLayer('light')
  rim.style.setProperty('mask', 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)')
  rim.style.setProperty('-webkit-mask', 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)')
  rim.style.setProperty('-webkit-mask-composite', 'xor')
  element.prepend(backdrop, tint, light, rim)

  let filter: SVGFilterElement | null = null
  let feImage: SVGFEImageElement | null = null
  let feMap: SVGFEDisplacementMapElement | null = null
  let lastMapKey = ''
  let refracting = false

  const ensureFilter = () => {
    if (filter) {
      return
    }
    const root = ensureSvgRoot()
    filter = document.createElementNS(SVG_NS, 'filter')
    filter.id = id
    filter.setAttribute('color-interpolation-filters', 'sRGB')
    filter.setAttribute('filterUnits', 'userSpaceOnUse')
    filter.setAttribute('x', '0')
    filter.setAttribute('y', '0')
    feImage = document.createElementNS(SVG_NS, 'feImage')
    feImage.setAttribute('x', '0')
    feImage.setAttribute('y', '0')
    feImage.setAttribute('result', 'map')
    feImage.setAttribute('preserveAspectRatio', 'none')
    feMap = document.createElementNS(SVG_NS, 'feDisplacementMap')
    feMap.setAttribute('in', 'SourceGraphic')
    feMap.setAttribute('in2', 'map')
    feMap.setAttribute('xChannelSelector', 'R')
    feMap.setAttribute('yChannelSelector', 'G')
    filter.append(feImage, feMap)
    root.append(filter)
  }

  const radiusFor = (width: number, height: number) => {
    const value = current.cornerRadius ?? 'auto'
    if (value === 'capsule') {
      return Math.min(width, height) / 2
    }
    if (typeof value === 'number') {
      return value
    }
    const parsed = Number.parseFloat(getComputedStyle(element).borderTopLeftRadius)
    return Number.isFinite(parsed) ? Math.min(parsed, Math.min(width, height) / 2) : 0
  }

  /** Draws the native recipe: fully in an SVG filter where that works, with stacked backdrop filters elsewhere. */
  const applyNative = (material: MaterialParameters & { optics: GlassOptics }, width: number, height: number, radius: number) => {
    const look = nativeLook(material, width, height, radius)
    refracting = (current.refraction ?? 'auto') !== 'none' &&
      (current.refraction === 'svg' || supportsSvgBackdropFilter())
    const { black, white, chroma } = look.face
    const levels = levelsToCss(white, black)
    const setBackdrop = (layer: HTMLElement, value: string) => {
      layer.style.backdropFilter = value
      layer.style.setProperty('-webkit-backdrop-filter', value)
    }
    if (refracting) {
      ensureFilter()
      const map = {
        width, height, cornerRadius: radius, cornerSmoothing: current.cornerSmoothing ?? 0.6, bezelWidth: look.height, nativeFan: look.fan,
      }
      const key = JSON.stringify([map, material])
      if (filter && key !== lastMapKey) {
        lastMapKey = key
        filter.setAttribute('width', String(width))
        filter.setAttribute('height', String(height))
        writeNativeFilter(filter, look, displacementMapUrl(map), width, height)
      }
      backdrop.style.backdropFilter = `url(#${id})`
      backdrop.style.opacity = ''
      setBackdrop(tint, '')
      tint.style.background = 'transparent'
    } else {
      // A blurred layer over the untouched page stands in for the sharp and wide
      // layers of the recipe; the next layer recolours both.
      setBackdrop(backdrop, `blur(${look.wideSigma.toFixed(2)}px)`)
      backdrop.style.opacity = look.extend === 0 ? '0.5' : '0.8'
      setBackdrop(
        tint,
        `saturate(${(chroma(0.4) / Math.max(white - black, 0.01)).toFixed(3)}) ` +
          `contrast(${levels.contrast.toFixed(3)}) brightness(${levels.brightness.toFixed(3)})`,
      )
      tint.style.background = look.tintColor.a > 0 ? cssColor(look.tintColor) : 'transparent'
    }

    // Rim light from above and below, following how far the edge turns away.
    const veil = (alpha: number) => `rgba(255,255,255,${Math.min(Math.max(alpha, 0), 1).toFixed(3)})`
    const strength = look.rim * material.specularOpacity
    const stops = look.rimStops.map(([y, share]) => [y, veil(1.2 * strength * share)] as const)
    rim.style.padding = '1px'
    rim.style.background = `linear-gradient(180deg, ${[
      ...stops.map(([y, color]) => `${color} ${y.toFixed(1)}px`),
      ...[...stops].reverse().map(([y, color]) => `${color} calc(100% - ${y.toFixed(1)}px)`),
    ].join(', ')})`

    const glow = veil(look.rim * material.keyLightAmount)
    light.style.boxShadow = `inset 0 2.5px 3px -1.5px ${glow}, inset 0 -2.5px 3px -1.5px ${glow}`
    light.style.background = current.interactive ? POINTER_GLOW : 'none'

    const { r, g, b } = material.shadowColor
    element.style.boxShadow = [
      `0 0 0 0.5px rgba(0,0,0,${(0.18 * Math.min(material.specularOpacity, 1)).toFixed(3)})`,
      look.shadowAlpha > 0
        ? `${material.shadowOffsetX}px ${material.shadowOffsetY}px ${(look.shadowBlur * 0.9).toFixed(1)}px ${material.shadowSpread}px ${cssColor({ r, g, b, a: look.shadowAlpha })}`
        : '',
      previous.boxShadow,
    ].filter(Boolean).join(', ')
  }

  /** Covers the page for people who asked their system for less transparency; the rim and shadow stay. */
  const applySolid = ({ r, g, b, a }: MaterialParameters['tint'], appearance: GlassAppearance) => {
    refracting = false
    for (const layer of [backdrop, tint]) {
      layer.style.backdropFilter = 'none'
      layer.style.setProperty('-webkit-backdrop-filter', 'none')
    }
    const gray = appearance === 'dark' ? 0.13 : 0.96
    const [red, green, blue] = [r, g, b].map((channel) => gray + (channel - gray) * a)
    tint.style.background = cssColor({ r: red, g: green, b: blue, a: 1 })
  }

  const apply = () => {
    const appearance = resolveAppearance(current.appearance)
    const material = { ...resolveMaterial({ variant: current.variant, tint: current.tint, appearance }), ...current.params }
    const rect = element.getBoundingClientRect()
    const width = Math.max(1, Math.round(rect.width))
    const height = Math.max(1, Math.round(rect.height))
    const radius = radiusFor(width, height)
    if (current.cornerRadius !== 'auto' && current.cornerRadius !== undefined) {
      Object.assign(element.style, cornerStyle(width, height, radius, current.cornerSmoothing ?? 0.6))
    }

    if (material.optics) {
      applyNative({ ...material, optics: material.optics }, width, height, radius)
      if (prefers(REDUCED_TRANSPARENCY)) {
        applySolid(material.tint, appearance)
      }
      return
    }

    const levels = levelsToCss(material.whiteLevel, material.blackLevel)
    const wantsSvg = (current.refraction ?? 'auto') !== 'none' &&
      (current.refraction === 'svg' || supportsSvgBackdropFilter()) &&
      material.displacementFactor > 0
    refracting = wantsSvg
    let urlPart = ''
    if (wantsSvg) {
      ensureFilter()
      const key = `tuned ${width}x${height}r${radius}s${current.cornerSmoothing ?? 0.6}b${material.bezelWidth}`
      if (key !== lastMapKey && feImage && filter && feMap) {
        lastMapKey = key
        filter.replaceChildren(feImage, feMap)
        const options = {
          width,
          height,
          cornerRadius: radius,
          cornerSmoothing: current.cornerSmoothing ?? 0.6,
          bezelWidth: material.bezelWidth,
        }
        const { maxSlope } = buildDisplacementPixels({ ...options, scale: 0.25 })
        feImage.setAttribute('href', displacementMapUrl(options))
        feImage.setAttribute('width', String(width))
        feImage.setAttribute('height', String(height))
        filter.setAttribute('width', String(width))
        filter.setAttribute('height', String(height))
        const strength =
          2 * maxSlope * (1 - 1 / Math.max(material.ior, 1.0001)) * (material.thickness + material.bezelWidth) *
          material.displacementFactor
        feMap.setAttribute('scale', strength.toFixed(2))
      }
      urlPart = `url(#${id}) `
    }

    const backdropFilter =
      `${urlPart}blur(${material.blur.toFixed(2)}px) saturate(${material.saturation.toFixed(3)}) ` +
      `contrast(${levels.contrast.toFixed(3)}) brightness(${levels.brightness.toFixed(3)})`
    backdrop.style.opacity = ''
    tint.style.backdropFilter = ''
    tint.style.removeProperty('-webkit-backdrop-filter')
    light.style.boxShadow = ''
    backdrop.style.backdropFilter = backdropFilter
    backdrop.style.setProperty('-webkit-backdrop-filter', backdropFilter.replace(urlPart, ''))
    tint.style.background = material.tint.a > 0 ? cssColor(material.tint) : 'transparent'

    // Rim: a thin gradient ring, brightest toward the light and its opposite.
    const angle = (material.lightDirection * 180) / Math.PI
    const specular = Math.min(1, material.specularOpacity * material.specularStrength)
    const opposite = Math.min(1, material.specularOpacity * material.oppositeSpecularStrength)
    const ringWidth = typeof material.specularWidth === 'number' ? material.specularWidth : 1
    rim.style.padding = `${ringWidth}px`
    rim.style.background =
      `linear-gradient(${angle}deg, rgba(255,255,255,${specular.toFixed(3)}) 0%, rgba(255,255,255,0) 38%, ` +
      `rgba(255,255,255,0) 62%, rgba(255,255,255,${opposite.toFixed(3)}) 100%)`

    // Key light: broad inner glow on the lit side, plus the interactive highlight.
    const keyAngle = 90 - (material.keyLightAngle * 180) / Math.PI
    const keyAlpha = Math.max(0, material.keyLightAmount * (1 + material.keyLightColorBias))
    const keyDepth = Math.max(4, material.bezelWidth * material.keyLightHeight)
    const layers = [
      `linear-gradient(${keyAngle}deg, rgba(255,255,255,${keyAlpha.toFixed(3)}) 0px, rgba(255,255,255,0) ${keyDepth.toFixed(1)}px)`,
    ]
    if (current.interactive) {
      layers.unshift(POINTER_GLOW)
    }
    light.style.background = layers.join(', ')

    const shadow = material.shadowColor.a > 0
      ? `${material.shadowOffsetX}px ${material.shadowOffsetY}px ${material.shadowBlur}px ${material.shadowSpread}px ${cssColor(material.shadowColor)}`
      : ''
    element.style.boxShadow = [shadow, previous.boxShadow].filter(Boolean).join(', ')
    if (prefers(REDUCED_TRANSPARENCY)) {
      applySolid(material.tint, appearance)
    }
  }

  const onPointerMove = (event: PointerEvent) => {
    const rect = element.getBoundingClientRect()
    element.style.setProperty('--glassform-x', `${event.clientX - rect.left}px`)
    element.style.setProperty('--glassform-y', `${event.clientY - rect.top}px`)
  }
  const onPointerEnter = () => element.style.setProperty('--glassform-glow', '0.18')
  const onPointerLeave = () => {
    element.style.setProperty('--glassform-glow', '0')
    element.style.transform = previous.transform
  }
  const onPointerDown = () => {
    element.style.setProperty('--glassform-glow', '0.32')
    if (!prefers('(prefers-reduced-motion: reduce)')) {
      element.style.transform = `${previous.transform} scale(1.04)`.trim()
    }
  }
  const onPointerUp = () => {
    element.style.setProperty('--glassform-glow', '0.18')
    element.style.transform = previous.transform
  }
  let interactiveBound = false
  const syncInteractive = () => {
    if (current.interactive && !interactiveBound) {
      element.style.transition = [previous.transition, 'transform 420ms cubic-bezier(0.34, 1.56, 0.64, 1)']
        .filter(Boolean)
        .join(', ')
      element.addEventListener('pointermove', onPointerMove)
      element.addEventListener('pointerenter', onPointerEnter)
      element.addEventListener('pointerleave', onPointerLeave)
      element.addEventListener('pointerdown', onPointerDown)
      element.addEventListener('pointerup', onPointerUp)
      element.addEventListener('pointercancel', onPointerUp)
      interactiveBound = true
    } else if (!current.interactive && interactiveBound) {
      unbindInteractive()
    }
  }
  const unbindInteractive = () => {
    element.removeEventListener('pointermove', onPointerMove)
    element.removeEventListener('pointerenter', onPointerEnter)
    element.removeEventListener('pointerleave', onPointerLeave)
    element.removeEventListener('pointerdown', onPointerDown)
    element.removeEventListener('pointerup', onPointerUp)
    element.removeEventListener('pointercancel', onPointerUp)
    element.style.transition = previous.transition
    interactiveBound = false
  }

  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => apply()) : null
  resizeObserver?.observe(element)
  const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null
  const transparency = typeof matchMedia === 'function' ? matchMedia(REDUCED_TRANSPARENCY) : null
  const onScheme = () => {
    if ((current.appearance ?? 'auto') === 'auto') {
      apply()
    }
  }
  media?.addEventListener?.('change', onScheme)
  transparency?.addEventListener?.('change', apply)

  const replace = (next: CssGlassOptions) => {
    current = { ...next }
    apply()
    syncInteractive()
  }
  replace(current)

  return {
    element,
    get refracting() {
      return refracting
    },
    update: (next: CssGlassOptions) => replace({ ...current, ...next }),
    replace,
    destroy() {
      resizeObserver?.disconnect()
      media?.removeEventListener?.('change', onScheme)
      transparency?.removeEventListener?.('change', apply)
      unbindInteractive()
      backdrop.remove()
      tint.remove()
      rim.remove()
      light.remove()
      filter?.remove()
      element.style.position = previous.position
      element.style.zIndex = previous.zIndex
      element.style.boxShadow = previous.boxShadow
      element.style.transform = previous.transform
      element.style.borderRadius = previous.borderRadius
      element.style.removeProperty('corner-shape')
      delete element.dataset.glassform
    },
  }
}
