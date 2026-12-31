# @glassform/solid

Liquid glass for Solid, as a ref. Tested with Solid 1.9 and 2.0.

It draws over ordinary page content, without a canvas. Chromium refracts the page behind the glass; Safari and Firefox blur and recolour it. [@glassform/css](../css) explains how and has the scores.

## Install

From a clone of the repository (the packages are not on npm yet):

```sh
pnpm install && pnpm build
```

## Use

```jsx
import { glassSurface } from '@glassform/solid'

function Play(props) {
  return (
    <button ref={glassSurface(() => ({ cornerRadius: 'capsule', tint: props.tint }))}>Play</button>
  )
}
```

Pass the options as a function: signals and props that it reads keep the glass up to date.

Options are those of [`glass()`](../css/README.md#use): `variant`, `tint`, `appearance`, `cornerRadius`, `cornerSmoothing`, `refraction`, `interactive` and `params`. Changing them updates the glass, and removing the element cleans it up.

## License

MIT
