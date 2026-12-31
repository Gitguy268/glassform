// The blurred backdrops for toolkits that give a shader only the sharp one:
// samples on a spiral, spread like a Gaussian. `sigma` is in pixels.
vec3 blurAt(vec2 p, float sigma, int count) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 96; i++) {
    if (i >= count) {
      break;
    }
    float share = (float(i) + 0.5) / float(count);
    float angle = float(i) * 2.39996323;
    sum += sceneAt(p + sigma * sqrt(-2.0 * log(1.0 - 0.99 * share)) * vec2(cos(angle), sin(angle)));
  }
  return sum / float(count);
}

vec3 wideAt(vec2 p) {
  return blurAt(p, 0.45 * BLUR * u_scale, EXTEND == 0.0 ? 24 : 96);
}

vec3 bodyAt(vec2 p) {
  return blurAt(p, 0.45 * BODY_BLUR * u_scale, 32);
}

vec3 spillAt(vec2 p) {
  return blurAt(p, SPILL_SIGMA * u_scale, 64);
}
