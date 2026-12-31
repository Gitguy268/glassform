import { glass, type CssGlassHandle, type CssGlassOptions } from '@glassform/css'
import * as solid from 'solid-js'

export type { CssGlassOptions } from '@glassform/css'

/**
 * Turns an element into liquid glass, as its ref:
 * `<nav ref={glassSurface(() => ({ variant: 'clear' }))}>`. Signals read in the function keep it up to date.
 */
export function glassSurface(options: () => CssGlassOptions = () => ({})) {
  return (element: HTMLElement) => {
    let handle: CssGlassHandle | undefined
    const draw = (next: CssGlassOptions) => {
      if (handle) {
        handle.replace(next)
      } else {
        handle = glass(element, next)
      }
    }
    // Effects run once the element is in the page. Solid 2 splits them into a tracked part and an effect.
    if ('onSettled' in solid) {
      solid.createEffect(options, (next) => draw(next))
    } else {
      ;(solid as unknown as { createEffect(run: () => void): void }).createEffect(() => draw(options()))
    }
    solid.onCleanup(() => handle?.destroy())
  }
}
