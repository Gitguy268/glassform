import { glass } from '@glassform/css'

export { default as GlassSurface } from './GlassSurface.svelte'

/** @param {import('@glassform/css').CssGlassOptions} [options] */
export function glassSurface(options = {}) {
  return (/** @type {HTMLElement} */ element) => {
    const handle = glass(element, options)
    return () => handle.destroy()
  }
}
