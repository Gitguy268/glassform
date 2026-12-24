// Import map so test pages can load the built packages without a bundler.
const map = {
  imports: {
    '@glassform/layout': '/packages/layout/dist/index.js',
    '@glassform/layout/animation': '/packages/layout/dist/animation.js',
    '@glassform/layout/dom': '/packages/layout/dist/dom.js',
    '@glassform/core': '/packages/core/dist/index.js',
    '@glassform/core/layout': '/packages/core/dist/layout.js',
    '@glassform/css': '/packages/css/dist/index.js',
    '@glassform/css/element': '/packages/css/dist/element.js',
    '@glassform/three': '/packages/three/dist/index.js',
    three: '/packages/three/node_modules/three/build/three.module.js',
    'modern-screenshot': '/packages/core/node_modules/modern-screenshot/dist/index.mjs',
  },
}
const script = document.createElement('script')
script.type = 'importmap'
script.textContent = JSON.stringify(map)
document.currentScript.after(script)
