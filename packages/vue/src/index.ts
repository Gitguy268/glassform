import { glass, type CssGlassHandle, type CssGlassOptions } from '@glassform/css'
import { defineComponent, h, withDirectives, type Directive, type PropType } from 'vue'

export type { CssGlassOptions } from '@glassform/css'

const handles = new WeakMap<HTMLElement, CssGlassHandle>()

/** Turns an element into liquid glass: `<nav v-glass="{ variant: 'clear' }">`. */
export const vGlass: Directive<HTMLElement, CssGlassOptions | undefined> = {
  mounted(element, { value }) {
    handles.set(element, glass(element, value ?? {}))
  },
  updated(element, { value }) {
    handles.get(element)?.replace(value ?? {})
  },
  beforeUnmount(element) {
    handles.get(element)?.destroy()
    handles.delete(element)
  },
}

/** Liquid glass over ordinary page content. Other attributes and listeners go to the element. */
export const GlassSurface = defineComponent({
  name: 'GlassSurface',
  props: {
    /** Element to render. */
    as: { type: String, default: 'div' },
    variant: String as PropType<CssGlassOptions['variant']>,
    tint: [String, Object] as PropType<CssGlassOptions['tint']>,
    appearance: String as PropType<CssGlassOptions['appearance']>,
    cornerRadius: [Number, String] as PropType<CssGlassOptions['cornerRadius']>,
    cornerSmoothing: Number,
    refraction: String as PropType<CssGlassOptions['refraction']>,
    interactive: Boolean,
    params: Object as PropType<CssGlassOptions['params']>,
  },
  setup(props, { slots }) {
    return () => {
      const { as, ...options } = props
      return withDirectives(h(as, slots.default?.()), [[vGlass, options]])
    }
  },
})
