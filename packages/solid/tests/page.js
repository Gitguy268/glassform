import { createSignal } from 'solid-js'
import { render } from '@solidjs/web'
import { glassSurface } from '../dist/index.js'

// What Solid's compiler makes of <button ref={glassSurface(options)}>, for a page without JSX.
const [options, set] = createSignal({})
window.set = set
window.unmount = render(() => ['button', 'div'].map((name) => {
  const element = document.createElement(name)
  element.id = name === 'button' ? 'pill' : 'chip'
  element.className = 'glassy'
  element.textContent = 'Glass'
  element.addEventListener('click', () => (window.clicks += 1))
  glassSurface(options)(element)
  return element
}), document.querySelector('#app'))
