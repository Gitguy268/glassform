# @glassform/angular

Liquid glass for Angular 20 and newer, as a standalone directive. Tested with Angular 22, without zone.js.

It draws over ordinary page content, without a canvas. Chromium refracts the page behind the glass; Safari and Firefox blur and recolour it. [@glassform/css](../css) explains how and has the scores.

## Install

From a clone of the repository (the packages are not on npm yet):

```sh
pnpm install && pnpm build
```

## Use

```ts
import { Component, signal } from '@angular/core'
import { GlassSurface } from '@glassform/angular'

@Component({
  selector: 'app-player',
  imports: [GlassSurface],
  template: `
    <button [glassSurface]="{ cornerRadius: 'capsule', tint: tint() }">Play</button>
    <nav glassSurface>Menu</nav>`,
})
export class Player {
  readonly tint = signal('#0a84ff')
}
```

Options are those of [`glass()`](../css/README.md#use): `variant`, `tint`, `appearance`, `cornerRadius`, `cornerSmoothing`, `refraction`, `interactive` and `params`. Changing them updates the glass, and removing the element cleans it up.

## License

MIT
