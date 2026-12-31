import { DestroyRef, Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core'
import { glass, type CssGlassHandle, type CssGlassOptions } from '@glassform/css'

export type { CssGlassOptions } from '@glassform/css'

/** Turns an element into liquid glass: `<nav [glassSurface]="{ variant: 'clear' }">`. */
@Directive({ selector: '[glassSurface]' })
export class GlassSurface {
  /** Options of the glass; none are needed. */
  readonly glassSurface = input<CssGlassOptions | ''>('')

  constructor() {
    const element: HTMLElement = inject(ElementRef).nativeElement
    let handle: CssGlassHandle | undefined
    afterRenderEffect(() => {
      const options = this.glassSurface() || {}
      if (handle) {
        handle.replace(options)
      } else {
        handle = glass(element, options)
      }
    })
    inject(DestroyRef).onDestroy(() => handle?.destroy())
  }
}
