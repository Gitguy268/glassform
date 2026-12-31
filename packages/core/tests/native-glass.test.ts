import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { resolveCorner } from '../src/corner-smoothing'
import { parseColor, resolveMaterial } from '../src/materials'
import { nativeFace, nativeShapeOptics, nativeTintMatrix } from '../src/native-glass'

// The values Core Animation reports for SwiftUI's own glass, dumped by fidelity/native.
const read = (path: string) => JSON.parse(readFileSync(`../../fidelity/${path}`, 'utf8'))
const { scenes } = read('scenes.json')
const dumps = read('native-captures/native-filters.json').scenes
const inputs = (id: string, filter: string) => dumps[id].filters.find((f: { filter: string }) => f.filter === filter).inputs

describe('native glass recipe', () => {
  it.each(scenes.filter((s: { shapes: unknown[] }) => s.shapes.length === 1).map((s: { id: string }) => [s.id, s]))(
    'has the lens and levels macOS uses in %s',
    (id, scene) => {
      const [shape] = scene.shapes
      const material = resolveMaterial({ variant: shape.variant, appearance: scene.appearance })
      const native = inputs(id, 'glassBackground')
      const { amount, height } = nativeShapeOptics(material.optics!, Math.min(shape.w, shape.h), material)
      expect(amount).toBeCloseTo(-native.inputInnerRefractionAmount, 1)
      expect(height).toBeCloseTo(native.inputInnerRefractionHeight, 1)
    },
  )

  it('fits the lens of a group to its smallest shape', () => {
    // From captures of two circles in one GlassEffectContainer (melt-11 and melt-23 in fidelity/holdout).
    const light = resolveMaterial({ variant: 'regular', appearance: 'light' })
    expect(nativeShapeOptics('regular-light', 51, light, 34)).toMatchObject({ amount: 17, height: 8.5 })
    const clear = nativeShapeOptics('clear', 50, resolveMaterial({ variant: 'clear' }), 31)
    expect(clear.amount).toBeCloseTo(20.15)
    expect(clear.height).toBeCloseTo(11.16)
  })

  it.each([['capsule-tint-blue-light-photo', '#0a84ff'], ['capsule-tint-red-light-photo', '#ff3b30']])(
    'colours glass like the tint matrix of %s',
    (id, color) => {
      const matrix = inputs(id, 'vibrantColorMatrix').inputColorMatrix
      const tint = nativeTintMatrix(parseColor(color), 'regular-light')
      for (const row of [0, 1, 2]) {
        const [r, g, b, , offset] = matrix.slice(row * 5, row * 5 + 5)
        // Light glass is never darker than about 0.5 before the tint.
        for (const luma of [0.5, 0.75, 1]) {
          expect(Math.abs((r + g + b) * luma + offset - (tint.slope[row] * luma + tint.offset[row]))).toBeLessThan(0.025)
        }
      }
    },
  )

  it('keeps the straight-line face near the curve on small light glass', () => {
    const material = resolveMaterial({ variant: 'regular', appearance: 'light' })
    const face = nativeFace(material.optics!, 44, material)
    for (const luma of [0, 0.5, 1]) {
      expect(Math.abs(face.black + (face.white - face.black) * luma - face.level(luma))).toBeLessThan(0.02)
    }
  })
})

describe('resolveCorner', () => {
  it('leaves circles alone and smooths capsules along their long sides only', () => {
    expect(resolveCorner(50, 50, 50, 0.6)).toMatchObject({ radius: 50, smoothingX: 0, smoothingY: 0 })
    expect(resolveCorner(110, 34, 34, 0.6)).toMatchObject({ radius: 34, smoothingX: 1, smoothingY: 0 })
    expect(resolveCorner(140, 80, 32, 0.6)).toMatchObject({ radius: 32, smoothingX: 1, smoothingY: 1 })
  })
})
