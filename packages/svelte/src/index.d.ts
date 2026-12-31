import type { CssGlassOptions } from '@glassform/css'
import type { Component, Snippet } from 'svelte'
import type { Attachment } from 'svelte/attachments'
import type { HTMLAttributes } from 'svelte/elements'

export type { CssGlassOptions } from '@glassform/css'

export type GlassSurfaceProps = CssGlassOptions & {
  /** Element to render. Defaults to `div`. */
  as?: keyof HTMLElementTagNameMap
  children?: Snippet
} & Omit<HTMLAttributes<HTMLElement>, 'children'>

/** Liquid glass over ordinary page content. Other attributes and listeners go to the element. */
export declare const GlassSurface: Component<GlassSurfaceProps>

/** Turns an element into liquid glass: `<nav {@attach glassSurface({ variant: 'clear' })}>`. */
export declare function glassSurface(options?: CssGlassOptions): Attachment<HTMLElement>
