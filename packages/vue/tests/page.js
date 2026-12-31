import { createApp, h, shallowRef, withDirectives } from 'vue'
import { GlassSurface, vGlass } from '../dist/index.js'

const options = shallowRef({})
const app = createApp({
  render: () => [
    h(GlassSurface, { as: 'button', id: 'pill', class: 'glassy', onClick: () => (window.clicks += 1), ...options.value }, () => 'Glass'),
    withDirectives(h('div', { id: 'chip' }, 'Chip'), [[vGlass, options.value]]),
  ],
})
app.mount('#app')
window.set = (next) => (options.value = next)
window.unmount = () => app.unmount()
