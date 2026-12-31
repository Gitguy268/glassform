# @glassform/vue

Liquid glass for Vue 3.3 and newer, as a component and as a directive.

It draws over ordinary page content, without a canvas. Chromium refracts the page behind the glass; Safari and Firefox blur and recolour it. [@glassform/css](../css) explains how and has the scores.

## Install

From a clone of the repository (the packages are not on npm yet):

```sh
pnpm install && pnpm build
```

## Use

```vue
<script setup>
import { GlassSurface, vGlass } from '@glassform/vue'
</script>

<template>
  <GlassSurface as="button" corner-radius="capsule" interactive @click="play">Play</GlassSurface>
  <nav v-glass="{ variant: 'clear' }">Menu</nav>
</template>
```

`GlassSurface` renders a `div` unless `as` names another element. Attributes and listeners go to that element.

Options are those of [`glass()`](../css/README.md#use): `variant`, `tint`, `appearance`, `cornerRadius`, `cornerSmoothing`, `refraction`, `interactive` and `params`. Changing them updates the glass, and removing the element cleans it up.

## License

MIT
