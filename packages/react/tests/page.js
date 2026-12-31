import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { GlassSurface } from '../dist/index.js'

const root = createRoot(document.querySelector('#app'))
window.set = (options) => root.render([
  createElement(GlassSurface, { key: 1, as: 'button', id: 'pill', className: 'glassy', onClick: () => (window.clicks += 1), ...options }, 'Glass'),
  createElement(GlassSurface, { key: 2, id: 'chip', ...options }, 'Chip'),
])
window.set({})
window.unmount = () => root.unmount()
