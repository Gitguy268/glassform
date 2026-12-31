<script>
  import { glassSurface } from './index.js'

  let { as = 'div', variant, tint, appearance, cornerRadius, cornerSmoothing, refraction, interactive, params, children, ...rest } = $props()
</script>

<svelte:element
  this={as}
  {...rest}
  {@attach glassSurface({ variant, tint, appearance, cornerRadius, cornerSmoothing, refraction, interactive, params })}
>
  {@render children?.()}
</svelte:element>
