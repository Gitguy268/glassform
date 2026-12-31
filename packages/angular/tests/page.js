import '@angular/compiler'
import { Component, provideZonelessChangeDetection, signal } from '@angular/core'
import { bootstrapApplication } from '@angular/platform-browser'
import { GlassSurface } from '../dist/index.js'

const options = signal({})
const Page = Component({
  selector: '#app',
  imports: [GlassSurface],
  template: `
    <button id="pill" class="glassy" [glassSurface]="options()" (click)="click()">Glass</button>
    <div id="chip" glassSurface>Chip</div>`,
})(class {
  options = options
  click() { window.clicks += 1 }
})
const app = await bootstrapApplication(Page, { providers: [provideZonelessChangeDetection()] })
window.set = (next) => options.set(next)
window.unmount = () => app.destroy()
