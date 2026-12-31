// Liquid glass for one rounded rectangle: the steps of crates/glassform/src/render.rs
// and the laws of packages/core/src/native-glass.ts, as one shader.
//
// scripts/export-recipe.mjs puts this file between a head and a main function for
// every toolkit and translates it, so it uses only what GLSL, Metal, SkSL and Godot
// have in common: no preprocessor, no arrays, no `out` parameters.
//
// The head provides the numbers of one recipe (AMOUNT_PER_SIZE and so on), and
//   vec4 u_rect       left, top, width, height in pixels
//   float u_radius    corner radius in pixels
//   float u_smoothing 0 = circular corners, 0.6 = Apple's
//   float u_scale     pixels per point
//   vec4 u_tint       colour and strength, not premultiplied
//   vec3 sceneAt(vec2 p), wideAt, bodyAt, spillAt    the backdrop at a pixel: sharp, and with
//                     a blur of BLUR, BODY_BLUR and SPILL_SIGMA points

float luma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec2 direction(vec2 v) {
  float size = length(v);
  return size < 0.0001 ? vec2(0.0, -1.0) : v / size;
}

// The corner |x/ex|^px + |y/ey|^py = 1 that fits a shape: smoothing of each axis.
vec2 cornerSmoothing(vec2 halfSize, float radius) {
  return min(vec2(clamp(u_smoothing, 0.0, 1.0) / 0.6), max(halfSize / radius - 1.0, vec2(0.0)) / CORNER_REACH_GAIN);
}

// Distance to the corner curve (x) and its normal (yz).
vec3 cornerSample(vec2 q, vec2 extent, vec2 exponent) {
  vec2 a = max(q, vec2(0.000001)) / extent;
  vec2 power = pow(a, exponent);
  float mean = 0.5 * (exponent.x + exponent.y);
  float sum = max(power.x + power.y, 0.000001);
  float f = pow(sum, 1.0 / mean);
  vec2 slope = f / (mean * sum) * exponent * power / a / extent;
  float steepness = max(length(slope), 0.000001);
  return vec3((f - 1.0) / steepness, slope / steepness);
}

// Distance to the edge in pixels, negative inside. `p` is measured from the centre.
float edgeDistance(vec2 p, vec2 halfSize, float radius) {
  vec2 smoothing = cornerSmoothing(halfSize, radius);
  float both = smoothing.x * smoothing.y;
  vec2 extent = radius * (1.0 + CORNER_EXTENT_GAIN * smoothing + CORNER_EXTENT_BOTH * both);
  vec2 exponent = 2.0 + CORNER_EXPONENT_GAIN * smoothing + CORNER_EXPONENT_BOTH * both + CORNER_EXPONENT_OTHER * smoothing.yx;
  vec2 edge = abs(p) - halfSize;
  vec2 q = edge + extent;
  float straight = max(edge.x, edge.y);
  if (min(q.x, q.y) <= 0.0 || straight > 16.0 * u_scale) {
    return straight;
  }
  if (max(smoothing.x, smoothing.y) <= 0.0) {
    return length(q) - radius;
  }
  // Walk to the curve and measure the straight distance to it.
  vec3 corner = cornerSample(q, extent, exponent);
  float outside = corner.x < 0.0 ? -1.0 : 1.0;
  vec2 foot = q - corner.x * corner.yz;
  corner = cornerSample(foot, extent, exponent);
  foot -= corner.x * corner.yz;
  corner = cornerSample(foot, extent, exponent);
  foot -= corner.x * corner.yz;
  return outside * length(q - foot);
}

// Direction the glass bends and is lit along.
vec2 edgeNormal(vec2 p, vec2 halfSize, float radius, float fan) {
  vec2 side = vec2(p.x >= 0.0 ? 1.0 : -1.0, p.y >= 0.0 ? 1.0 : -1.0);
  vec2 smoothing = cornerSmoothing(halfSize, radius);
  vec2 q = abs(p) - halfSize + radius * (1.0 + CORNER_REACH_GAIN * min(smoothing.x, smoothing.y));
  vec2 straight = q.x >= q.y ? vec2(side.x, 0.0) : vec2(0.0, side.y);
  if (min(q.x, q.y) > 0.0) {
    straight = side * direction(q);
  }
  return direction(mix(straight, p / halfSize, fan));
}

float hat(float x) {
  return max(1.0 - abs(x), 0.0);
}

// Tint curve from its value where the channel is highest, lowest and halfway.
vec3 tintCurve(float high, float low, float middle, vec3 f) {
  return low + (high - low) * f + (middle - 0.5 * (high + low)) * 4.0 * f * (1.0 - f);
}

vec3 tinted(vec3 color) {
  vec3 tint = u_tint.rgb;
  float high = max(max(tint.r, tint.g), tint.b);
  float low = min(min(tint.r, tint.g), tint.b);
  vec3 painted = 0.3125 * color - 0.25 + 1.1765 * high + 0.011 * high * high;
  if (high - low >= 1.0 / 512.0) {
    float saturation = (high - low) / high;
    vec3 f = (tint - low) / (high - low);
    float at = (max(high, 0.5) - 0.5) * 8.0;
    vec4 column = vec4(hat(at), hat(at - 1.0), hat(at - 2.0), hat(at - 3.0));
    float last = hat(at - 4.0);
    float row = max(saturation * 8.0 - 1.0, 0.0);
    float gain = min(high * 2.0, 1.0) / 1000.0;
    vec3 black = tintCurve(gain * tintBlackMax(column, last, row), gain * tintBlackMin(column, last, row), high * (TINT_BLACK - TINT_BLACK_FALL * saturation), f);
    vec3 white = tint;
    if (DARK > 0.0) {
      white = tintCurve(gain * tintWhiteMax(column, last, row), gain * tintWhiteMin(column, last, row), high * (1.14 - 0.568 * saturation), f);
    }
    painted = luma(color) * (white - black) + black;
  }
  return clamp(mix(color, painted, u_tint.a), vec3(0.0), vec3(1.0));
}

// Colour of one pixel, premultiplied: opaque on the glass, only shadow around it.
vec4 glass(vec2 pos) {
  vec2 halfSize = 0.5 * u_rect.zw;
  float radius = max(min(u_radius, min(halfSize.x, halfSize.y)), 0.001);
  vec2 p = pos - u_rect.xy - halfSize;
  float size = 2.0 * min(halfSize.x, halfSize.y) / u_scale;
  float growth = EXTEND == 0.0 ? 0.0 : clamp((size - 64.0) / 96.0, 0.0, 1.0);

  float shadow = 0.0;
  if (SHADOW_OPACITY > 0.0) {
    vec2 q = abs(p - vec2(0.0, SHADOW_OFFSET * u_scale)) - halfSize + radius;
    float far = length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - radius;
    float sigma = 0.45 * SHADOW_BLUR * (1.0 + 5.0 * growth) / 6.0 * u_scale;
    shadow = SHADOW_OPACITY * (SHADOW_BASE + SHADOW_GROWTH * growth) / (1.0 + exp(1.7 * far / sigma));
  }
  float depth = -edgeDistance(p, halfSize, radius) / u_scale;
  if (depth < -2.0) {
    return vec4(0.0, 0.0, 0.0, shadow);
  }

  // Lens: the rim of a sphere, strongest at the edge and flat past its height.
  vec2 normal = edgeNormal(p, halfSize, radius, EXTEND != 0.0 && size > 64.0 ? 0.5 : 0.0);
  float u = clamp(1.0 - depth / min(HEIGHT_PER_SIZE * size, MAX_HEIGHT), 0.0, 1.0);
  float bend = min(AMOUNT_PER_SIZE * size, MAX_AMOUNT) * u_scale * (1.0 - sqrt(max(1.0 - u * u, 0.0)));
  vec2 bent = pos - normal * bend;
  float spread = SHARP_BLUR * u_scale;
  vec3 backdrop = 0.25 * (sceneAt(bent + vec2(-spread, -spread)) + sceneAt(bent + vec2(spread, -spread))
    + sceneAt(bent + vec2(-spread, spread)) + sceneAt(bent + vec2(spread, spread)));
  backdrop = mix(backdrop, growth > 0.0 ? bodyAt(bent) : wideAt(bent), min(BODY_MIX + growth, 1.0));
  // macOS mixes in what lies just outside, in the last point before the edge.
  float outer = OUTER * clamp(1.0 - depth, 0.0, 1.0);
  if (outer > 0.0) {
    float reach = max(size / 4.0, 16.0);
    float v = clamp(1.0 - depth / reach, 0.0, 1.0);
    backdrop = mix(backdrop, sceneAt(pos + normal * reach * u_scale * (1.0 - sqrt(max(1.0 - v * v, 0.0)))), outer);
  }
  if (EXTEND != 0.0) {
    // Regular glass: lighten or darken by a wide blur that is not refracted.
    vec3 wide = wideAt(pos);
    vec3 extended = EXTEND > 0.0 ? max(backdrop, wide) : min(backdrop, wide);
    backdrop = mix(mix(backdrop, extended, EXTEND_SHARE), wide, WIDE_SHARE);
    if (growth > 0.0) {
      backdrop = mix(backdrop, spillAt(pos), growth * SPILL);
    }
  }

  // Face: brightness is lifted and compressed, colour gains some strength.
  float brightness = max(luma(backdrop), 0.0);
  float range = WHITE_LEVEL - BLACK_LEVEL;
  float cap = max(1.0 - FACE_MAX_LUMA + CAP_DROP * clamp((size - 64.0) / 40.0, 0.0, 1.0), 0.0) * CAP_GAIN;
  float keep = 1.0 - cap * pow(max(brightness, 0.000001), CAP_POWER);
  float filled = mix((BLACK_LEVEL + brightness * range) * keep, 1.0, FILL);
  float level = filled + growth * (LIFT_A + (LIFT_B + LIFT_C * filled) * filled);
  float chroma = SATURATION * range * (1.0 - FILL) * CHROMA_BOOST * keep * (1.0 + growth * LIFT_CHROMA);
  vec3 face = level + (backdrop - brightness) * chroma;
  if (RING > 0.0) {
    float ring = edgeDistance(p - vec2(0.0, RING_OFFSET * u_scale), halfSize, radius) / u_scale;
    face *= 1.0 - RING * exp(-ring * ring / RING_FALLOFF);
  }
  face = clamp(face, vec3(0.0), vec3(1.0));
  if (u_tint.a > 0.0) {
    face = tinted(face);
  }

  // Rim light from above and below: a bright line on the edge and a glow inside it.
  float angle = acos(clamp(abs(normal.y), 0.0, 1.0)) / HALF_PI;
  float line = LINE_GAIN * clamp((LINE_WIDTH - depth) * u_scale + 0.5, 0.0, 1.0) * pow(max(1.0 - angle, 0.000001), LINE_POWER);
  float lobe = cos(min(angle * GLOW_SPREAD, 1.0) * HALF_PI);
  float glow = max(GLOW * exp(-max(depth, 0.0) / GLOW_DEPTH) - GLOW_FLOOR, 0.0) * lobe * lobe;
  vec3 lit = face * RIM_GAIN + luma(face) * RIM_LUMA + RIM_OFFSET;
  vec3 interior = clamp(mix(face, lit, line + glow), vec3(0.0), vec3(1.0));

  // Dark hairline just outside the edge, where the rim light is weakest.
  vec3 around = sceneAt(pos) * (1.0 - shadow);
  float side = sin(min(angle * HAIRLINE_SPREAD, 1.0) * HALF_PI);
  side = mix(side * side, 1.0, HAIRLINE_BASE);
  vec3 hairline = mix(around, max(around * (1.0 - HAIRLINE_FADE) - HAIRLINE_DEPTH, vec3(0.0)), side);
  if (u_tint.a > 0.0 && DARK == 0.0) {
    hairline = tinted(hairline);
  }
  around = mix(around, hairline, clamp((depth + HAIRLINE_WIDTH) * u_scale + 0.5, 0.0, 1.0));
  return vec4(mix(around, interior, clamp(depth * u_scale + 0.5, 0.0, 1.0)), 1.0);
}
