# @glassform/svelte

Liquid glass for Svelte 5.29 and newer, as a component and as an attachment.

It draws over ordinary page content, without a canvas. Chromium refracts the page behind the glass; Safari and Firefox blur and recolour it. [@glassform/css](../css) explains how and has the scores.

## Install

From a clone of the repository (the packages are not on npm yet):

```sh
pnpm install && pnpm build
```

## Use

```svelte
<script>
  import { GlassSurface, glassSurface } from '@glassform/svelte'
</script>

<GlassSurface as="button" cornerRadius="capsule" interactive onclick={play}>Play</GlassSurface>
<nav {@attach glassSurface({ variant: 'clear' })}>Menu</nav>
```

`GlassSurface` renders a `div` unless `as` names another element. Attributes and listeners go to that element.

Options are those of [`glass()`](../css/README.md#use): `variant`, `tint`, `appearance`, `cornerRadius`, `cornerSmoothing`, `refraction`, `interactive` and `params`. Changing them updates the glass, and removing the element cleans it up.

## License

MIT
