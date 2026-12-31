<script>
  import { GlassSurface, glassSurface } from '../src/index.js'

  let options = $state.raw({})
  window.set = (next) => (options = next)
</script>

<GlassSurface as="button" id="pill" class="glassy" onclick={() => (window.clicks += 1)} {...options}>Glass</GlassSurface>
<div id="chip" {@attach glassSurface(options)}>Chip</div>
