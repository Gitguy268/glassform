/**
 * GLSL ES 3.00 versions of the WGSL passes in ./shaders.ts, used by the WebGL2
 * backend. Keep the two files in step: every function here mirrors the WGSL
 * function of the same name. The WebGL2-vs-WebGPU parity test renders both.
 *
 * Orientation: every offscreen pass works in top-down texture space, the same
 * as WGSL (uv.y = 0 is the first texture row = top of the image). Only the
 * final present pass into the default framebuffer flips.
 */
import { shadingConstants } from './native-glass'
import {
  BackdropMetricsBoundsLayout,
  BlurParamsLayout,
  ContentDataLayout,
  GlobalsLayout,
  HtmlCompositeParamsLayout,
  ShapeDataLayout,
} from './renderer/shader-layouts'
import { cornerConstants } from './corner-smoothing'

const HEADER = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`

/** Fullscreen triangle without vertex buffers. `flipY` is used only for the final present. */
export const GL_FULLSCREEN_VERTEX = /* glsl */ `${HEADER}
uniform float u_flipY;
out vec2 v_uv;
void main() {
  vec2 position = vec2(
    gl_VertexID == 2 ? 3.0 : -1.0,
    gl_VertexID == 0 ? -3.0 : 1.0
  );
  v_uv = vec2(position.x * 0.5 + 0.5, u_flipY > 0.5 ? 0.5 - position.y * 0.5 : 0.5 + position.y * 0.5);
  gl_Position = vec4(position, 0.0, 1.0);
}
`

const FRAGMENT_PRELUDE = /* glsl */ `${HEADER}
in vec2 v_uv;
out vec4 fragColor;
`

export const GL_DOWNSAMPLE_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
uniform sampler2D inputTexture;
void main() {
  vec2 textureSize = vec2(textureSize(inputTexture, 0));
  vec2 texel = 1.0 / max(textureSize, vec2(1.0));
  vec2 clampedUv = clamp(v_uv, vec2(0.0), vec2(1.0));
  fragColor = (
    textureLod(inputTexture, clampedUv + texel * vec2(-0.5, -0.5), 0.0) +
    textureLod(inputTexture, clampedUv + texel * vec2(0.5, -0.5), 0.0) +
    textureLod(inputTexture, clampedUv + texel * vec2(-0.5, 0.5), 0.0) +
    textureLod(inputTexture, clampedUv + texel * vec2(0.5, 0.5), 0.0)
  ) * 0.25;
}
`

export const GL_UPSAMPLE_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
uniform sampler2D inputTexture;
void main() {
  fragColor = textureLod(inputTexture, v_uv, 0.0);
}
`

export const GL_TEXTURE_BLIT_SHADER = GL_UPSAMPLE_SHADER

export const GL_ADAPTIVE_BLUR_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
${BlurParamsLayout.glslStruct('BlurParams')}
${BlurParamsLayout.glslUniform('BlurParams', 'u_blurParams')}
uniform sampler2D inputTexture;

const float ADAPTIVE_BLUR_TAP_RADIUS = 6.0;
const float ADAPTIVE_BLUR_CENTER_WEIGHT = 0.13702282;
const float ADAPTIVE_BLUR_PAIR_OFFSETS[3] = float[3](1.4584295, 3.4039848, 5.3518057);
const float ADAPTIVE_BLUR_PAIR_WEIGHTS[3] = float[3](0.23933733, 0.1394403, 0.052710965);

void main() {
  BlurParams blurParams = loadBlurParams();
  vec2 textureSize = vec2(textureSize(inputTexture, 0));
  vec2 blurStep =
    blurParams.params.xy /
    max(textureSize, vec2(1.0)) *
    (blurParams.params.z / ADAPTIVE_BLUR_TAP_RADIUS);
  vec2 clampedUv = clamp(v_uv, vec2(0.0), vec2(1.0));

  vec4 color = textureLod(inputTexture, clampedUv, 0.0) * ADAPTIVE_BLUR_CENTER_WEIGHT;
  for (int i = 0; i < 3; i++) {
    vec2 offset = blurStep * ADAPTIVE_BLUR_PAIR_OFFSETS[i];
    float weight = ADAPTIVE_BLUR_PAIR_WEIGHTS[i];
    color += (
      textureLod(inputTexture, clamp(clampedUv + offset, vec2(0.0), vec2(1.0)), 0.0) +
      textureLod(inputTexture, clamp(clampedUv - offset, vec2(0.0), vec2(1.0)), 0.0)
    ) * weight;
  }
  fragColor = color;
}
`

const SHADER_SHARED = /* glsl */ `
${GlobalsLayout.glslStruct('Globals')}
${GlobalsLayout.glslUniform('Globals', 'u_globals')}
${ShapeDataLayout.glslStruct('ShapeData')}
${ShapeDataLayout.glslFetch('ShapeData', 'u_shapes')}
uniform highp sampler2D u_submersionCells;

Globals globals;

const float SDF_EPSILON = 0.0001;
${cornerConstants('glsl')}
const float SDF_NORMAL_ANGLE_INV_PI = 0.3183098861837907;
const float SDF_SMOOTH_UNION_DEPTH = 0.25;
const int SDF_BLEND_SUPPORT_KERNEL_RADIUS = 2;
const float DEBUG_DISPLACEMENT_ENCODE_SCALE = 0.01;
const float SPECULAR_DISTANCE_SCALE_FLOOR = 0.25;
const float SPECULAR_EDGE_FEATHER_PX = 1.0;

struct SdfSample {
  float distance;
  vec2 gradient;
  float submergedArea;
  vec4 optics;
};

struct SmoothUnionResult {
  float distance;
  float leftWeight;
  float rightWeight;
};

vec2 normalizeSdfGradient(vec2 gradient) {
  float magnitude = length(gradient);
  if (magnitude < SDF_EPSILON) {
    return vec2(0.0, -1.0);
  }
  return gradient / magnitude;
}

SdfSample hardUnion(SdfSample left, SdfSample right) {
  if (left.distance <= right.distance) {
    return left;
  }
  return right;
}

float normalAngleGate(float value) {
  float x = clamp(value, 0.0, 1.0);
  return clamp(x + x * x - x * x * x, 0.0, 1.0);
}

vec2 shapeLocalPos(ShapeData shape, vec2 pos) {
  return vec2(
    shape.inverse0.x * pos.x + shape.inverse0.y * pos.y + shape.inverse0.z,
    shape.inverse1.x * pos.x + shape.inverse1.y * pos.y + shape.inverse1.z
  );
}

// Signed distance estimate to the corner |x/ex|^px + |y/ey|^py = 1 (exact for arcs) and its normal.
vec3 cornerSample(vec2 q, vec2 extent, vec2 exponent) {
  vec2 a = max(q, vec2(0.0)) / extent;
  float mean = 0.5 * (exponent.x + exponent.y);
  float sum = max(pow(a.x, exponent.x) + pow(a.y, exponent.y), 0.000001);
  float f = pow(sum, 1.0 / mean);
  vec2 slope = f / (mean * sum) * exponent * pow(a, exponent - vec2(1.0)) / extent;
  float steepness = max(length(slope), 0.000001);
  return vec3((f - 1.0) / steepness, slope / steepness);
}

float sdSmoothRoundRect(vec2 edge, float radius, vec2 smoothing) {
  float both = smoothing.x * smoothing.y;
  vec2 extent = radius * (vec2(1.0 + CORNER_EXTENT_BOTH * both) + CORNER_EXTENT_GAIN * smoothing);
  vec2 q = edge + extent;
  if (min(q.x, q.y) <= 0.0) {
    return max(edge.x, edge.y);
  }
  vec2 exponent = vec2(2.0 + CORNER_EXPONENT_BOTH * both) + CORNER_EXPONENT_GAIN * smoothing + CORNER_EXPONENT_OTHER * smoothing.yx;
  vec3 estimate = cornerSample(q, extent, exponent);
  if (max(smoothing.x, smoothing.y) <= 0.0) {
    return estimate.x;
  }
  vec2 foot = q;
  for (int i = 0; i < 2; i++) {
    foot = foot - estimate.x * estimate.yz;
    estimate = cornerSample(foot, extent, exponent);
  }
  foot = foot - estimate.x * estimate.yz;
  vec2 a = q / extent;
  return (pow(a.x, exponent.x) + pow(a.y, exponent.y) > 1.0 ? 1.0 : -1.0) * distance(q, foot);
}

vec2 roundRectNormal(vec2 centered, vec2 halfSize, float radius, vec2 smoothing, float fan) {
  vec2 side = vec2(centered.x >= 0.0 ? 1.0 : -1.0, centered.y >= 0.0 ? 1.0 : -1.0);
  float reach = radius * (1.0 + CORNER_REACH_GAIN * min(smoothing.x, smoothing.y));
  vec2 q = abs(centered) - halfSize + vec2(reach);
  vec2 corner = side * normalize(max(q, vec2(SDF_EPSILON)));
  vec2 straight = q.x >= q.y ? vec2(side.x, 0.0) : vec2(0.0, side.y);
  return mix(min(q.x, q.y) <= 0.0 ? straight : corner, centered / halfSize, fan);
}

// Distance (x) and normal (yz) of one shape in device pixels.
vec3 shapeField(ShapeData shape, vec2 localPos) {
  vec2 halfSize = shape.geometry.xy;
  vec2 edge = abs(localPos - halfSize) - halfSize;
  vec2 normal = roundRectNormal(localPos - halfSize, halfSize, shape.inverse1.w, shape.geometry.zw, shape.contentRange.z);
  return vec3(
    sdSmoothRoundRect(edge, shape.inverse1.w, shape.geometry.zw) * shape.inverse0.w,
    normalizeSdfGradient(vec2(
      dot(vec2(shape.inverse0.x, shape.inverse1.x), normal),
      dot(vec2(shape.inverse0.y, shape.inverse1.y), normal)
    ))
  );
}

float shapeDistance(ShapeData shape, vec2 pos) {
  return shapeField(shape, shapeLocalPos(shape, pos)).x;
}

float submersionGridValue(ShapeData shape, int x, int y, int columns, int rows) {
  int clampedX = clamp(x, 0, columns - 1);
  int clampedY = clamp(y, 0, rows - 1);
  int cellIndex = int(round(shape.submersionGrid.x)) + clampedY * columns + clampedX;
  vec4 packedValues = texelFetch(u_submersionCells, ivec2(0, cellIndex / 4), 0);
  int lane = cellIndex - (cellIndex / 4) * 4;
  return lane == 0 ? packedValues.x : lane == 1 ? packedValues.y : lane == 2 ? packedValues.z : packedValues.w;
}

float submersionGridCutoffWeight(float offset, int kernelRadius) {
  float radius = float(kernelRadius) + 0.5;
  float t = clamp((radius - abs(offset)) * 2.0, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

float submersionGridGaussianWeight(vec2 offset, int kernelRadius) {
  return exp(-0.5 * dot(offset, offset)) *
    submersionGridCutoffWeight(offset.x, kernelRadius) *
    submersionGridCutoffWeight(offset.y, kernelRadius);
}

float shapeSubmergedArea(ShapeData shape, vec2 localPos) {
  if (globals.sdfParams0.x <= 0.5) {
    return 0.0;
  }

  vec2 size = max(shape.geometry.xy * 2.0, vec2(SDF_EPSILON));
  vec2 uv = clamp(localPos / size, vec2(0.0), vec2(1.0));
  int columns = max(int(round(shape.submersionGrid.y)), 1);
  int rows = max(int(round(shape.submersionGrid.z)), 1);
  vec2 gridCoord = uv * vec2(float(columns), float(rows)) - vec2(0.5);
  ivec2 center = ivec2(floor(gridCoord + vec2(0.5)));
  int kernelRadius = SDF_BLEND_SUPPORT_KERNEL_RADIUS;
  float weightedSum = 0.0;
  float weightSum = 0.0;

  for (int offsetY = -2; offsetY <= 2; offsetY++) {
    for (int offsetX = -2; offsetX <= 2; offsetX++) {
      if (abs(offsetX) > kernelRadius || abs(offsetY) > kernelRadius) {
        continue;
      }
      ivec2 cell = center + ivec2(offsetX, offsetY);
      vec2 offset = vec2(cell) - gridCoord;
      float weight = submersionGridGaussianWeight(offset, kernelRadius);
      weightedSum += submersionGridValue(shape, cell.x, cell.y, columns, rows) * weight;
      weightSum += weight;
    }
  }

  if (weightSum <= SDF_EPSILON) {
    return submersionGridValue(shape, center.x, center.y, columns, rows);
  }
  return weightedSum / weightSum;
}

SdfSample shapeSdfSample(ShapeData shape, vec2 pos) {
  vec2 localPos = shapeLocalPos(shape, pos);
  vec3 field = shapeField(shape, localPos);
  return SdfSample(field.x, field.yz, shapeSubmergedArea(shape, localPos), shape.optics);
}

float normalGateForSamples(SdfSample left, SdfSample right) {
  float normalAlignment = clamp(dot(left.gradient, right.gradient), -1.0, 1.0);
  float normalGate = 1.0;
  if (globals.sdf.x > 0.5) {
    float normalizedAngle = acos(normalAlignment) * SDF_NORMAL_ANGLE_INV_PI;
    normalGate = normalAngleGate(normalizedAngle);
  }
  return normalGate;
}

float smoothUnionWeight(SdfSample left, SdfSample right, float blendDistance) {
  return clamp(0.5 + 0.5 * (right.distance - left.distance) / max(blendDistance, SDF_EPSILON), 0.0, 1.0);
}

SmoothUnionResult hardUnionResult(float leftDistance, float rightDistance) {
  if (leftDistance <= rightDistance) {
    return SmoothUnionResult(leftDistance, 1.0, 0.0);
  }
  return SmoothUnionResult(rightDistance, 0.0, 1.0);
}

SmoothUnionResult finiteSmoothUnionResult(float leftDistance, float rightDistance, float correction, float correctionDerivative) {
  bool leftIsMin = leftDistance <= rightDistance;
  float leftWeight = leftIsMin ? 1.0 - correctionDerivative : correctionDerivative;
  return SmoothUnionResult(min(leftDistance, rightDistance) - correction, leftWeight, 1.0 - leftWeight);
}

SmoothUnionResult conservativeSmoothUnionResult(float leftDistance, float rightDistance, float blendDistance) {
  float k = max(blendDistance, SDF_EPSILON);
  float progress = clamp(1.0 - abs(leftDistance - rightDistance) / k, 0.0, 1.0);
  if (progress <= SDF_EPSILON) {
    return hardUnionResult(leftDistance, rightDistance);
  }

  float acceleration = clamp(globals.sdfParams0.y, 0.0, 1.0);
  float inverseProgress = 1.0 - progress;
  float remappedProgress = clamp(progress - acceleration * progress * inverseProgress * inverseProgress, 0.0, 1.0);
  float remapDerivative = 1.0 - acceleration * (inverseProgress * inverseProgress - 2.0 * progress * inverseProgress);
  float correction = k * SDF_SMOOTH_UNION_DEPTH * remappedProgress * remappedProgress;
  float derivative = clamp(2.0 * SDF_SMOOTH_UNION_DEPTH * remappedProgress * remapDerivative, 0.0, 1.0);
  return finiteSmoothUnionResult(leftDistance, rightDistance, correction, derivative);
}

SmoothUnionResult smoothUnionResult(float leftDistance, float rightDistance, float blendDistance) {
  return conservativeSmoothUnionResult(leftDistance, rightDistance, blendDistance);
}

float smoothstep01(float value) {
  float x = clamp(value, 0.0, 1.0);
  return x * x * (3.0 - 2.0 * x);
}

float submergedAreaKScale(float submergedArea) {
  if (globals.sdfParams0.x <= 0.5) {
    return 1.0;
  }
  float area = clamp(submergedArea, 0.0, 1.0);
  return 1.0 - smoothstep01(area);
}

SdfSample smoothUnion(SdfSample left, SdfSample right, float smoothing, float normalGate) {
  float baseBlendDistance = smoothing * normalGate;
  if (baseBlendDistance <= SDF_EPSILON) {
    return hardUnion(left, right);
  }

  float baseH = smoothUnionWeight(left, right, baseBlendDistance);
  float submergedArea = mix(right.submergedArea, left.submergedArea, baseH);
  float kScale = submergedAreaKScale(submergedArea);
  float blendDistance = baseBlendDistance * kScale;
  if (blendDistance <= SDF_EPSILON) {
    return hardUnion(left, right);
  }

  SmoothUnionResult unionResult = smoothUnionResult(left.distance, right.distance, blendDistance);
  return SdfSample(
    unionResult.distance,
    normalizeSdfGradient(left.gradient * unionResult.leftWeight + right.gradient * unionResult.rightWeight),
    submergedArea,
    left.optics * unionResult.leftWeight + right.optics * unionResult.rightWeight
  );
}

SdfSample sceneSdfSample(vec2 pos, int shapeCount, float smoothing) {
  SdfSample result = SdfSample(1e5, vec2(0.0, -1.0), 0.0, vec4(0.0));
  bool found = false;
  for (int i = 0; i < shapeCount; i++) {
    SdfSample nextSample = shapeSdfSample(fetchShapeData(i), pos);
    if (!found) {
      result = nextSample;
      found = true;
    } else {
      float centerNormalGate = normalGateForSamples(result, nextSample);
      result = smoothUnion(result, nextSample, smoothing, centerNormalGate);
    }
  }
  return result;
}

float smootherstep(float value) {
  float x = clamp(value, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

float smootherstepDerivative(float value) {
  float x = clamp(value, 0.0, 1.0);
  return 30.0 * x * x * (x * (x - 2.0) + 1.0);
}

vec2 convexSquircle(float x) {
  float u = 1.0 - clamp(x, 0.0, 1.0);
  float inside = max(1.0 - pow(u, 4.0), 0.0001);
  float height = sqrt(inside);
  float derivative = 2.0 * pow(u, 3.0) / sqrt(inside);
  return vec2(height, derivative);
}

vec2 concaveCircle(float x) {
  vec2 squircle = convexSquircle(x);
  return vec2(1.0 - squircle.x, -squircle.y);
}

vec2 evaluateHeightProfile(float profileIndex, float x) {
  if (profileIndex < 0.5) {
    return convexSquircle(x);
  }
  if (profileIndex < 1.5) {
    return concaveCircle(x);
  }
  vec2 convex = convexSquircle(x);
  vec2 concave = concaveCircle(x);
  float blend = smootherstep(x);
  float blendDerivative = smootherstepDerivative(x);
  float height = mix(convex.x, concave.x, blend);
  float derivative = mix(convex.y, concave.y, blend) + (concave.x - convex.x) * blendDerivative;
  return vec2(height, derivative);
}
`

export const GL_DISPLACEMENT_FIELD_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
${SHADER_SHARED}

void main() {
  globals = loadGlobals();
  int shapeCount = int(globals.shape.z);
  vec2 fragCoord = v_uv * globals.canvas.xy;
  SdfSample sdfSample = sceneSdfSample(fragCoord, shapeCount, globals.shape.x);
  float distance = sdfSample.distance;
  float fillMask = 1.0 - smoothstep(0.0, 1.4, distance);
  float pixelWidth = max(fwidth(distance), 0.75);
  float bezelWidth = max(globals.shape.y, pixelWidth * 2.0);
  float inwardDistance = max(-distance, 0.0);
  float bezelProgress = clamp(inwardDistance / bezelWidth, 0.0, 1.0);
  float surfaceDerivative = inwardDistance > bezelWidth
    ? 0.0
    : evaluateHeightProfile(globals.shape.w, bezelProgress).y;
  float clampedSlope = min(surfaceDerivative, tan(1.4835298));
  vec2 surfaceSlope = sdfSample.gradient * clampedSlope;
  fragColor = vec4(surfaceSlope * fillMask, 0.0, fillMask);
}
`

export const GL_SHADOW_MASK_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
${SHADER_SHARED}

void main() {
  globals = loadGlobals();
  int shapeCount = int(globals.shape.z);
  vec2 fragCoord = v_uv * globals.canvas.xy;
  vec2 shadowCoord = fragCoord - globals.shadow.xy;
  SdfSample field = sceneSdfSample(shadowCoord, shapeCount, globals.shape.x);
  float distance = field.distance - globals.shadow.z;
  float pixelWidth = max(fwidth(distance), 0.75);
  float alpha = 1.0 - smoothstep(0.0, pixelWidth, distance);
  fragColor = vec4(0.0, 0.0, 0.0, alpha * (globals.opticsShadow.x + globals.opticsShadow.y * field.optics.z));
}
`

export const GL_SHADOW_COMPOSITE_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
${GlobalsLayout.glslStruct('Globals')}
${GlobalsLayout.glslUniform('Globals', 'u_globals')}
uniform sampler2D sceneTexture;
uniform sampler2D shadowMaskTexture;

void main() {
  Globals globals = loadGlobals();
  vec4 sceneColor = textureLod(sceneTexture, v_uv, 0.0);
  float shadowMask = textureLod(shadowMaskTexture, v_uv, 0.0).a;
  float containerOpacity = clamp(globals.container.x, 0.0, 1.0);
  float shadowOpacity = clamp(shadowMask * globals.shadowColor.a * containerOpacity, 0.0, 1.0);
  vec3 color = mix(sceneColor.rgb, globals.shadowColor.rgb, shadowOpacity);
  fragColor = vec4(color, sceneColor.a);
}
`

export const GL_GLASS_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
${SHADER_SHARED}
uniform sampler2D backgroundTextureSharp;
uniform sampler2D backgroundTextureBlurred;
uniform sampler2D glassContentTexture;
uniform sampler2D displacementFieldTexture;
uniform sampler2D shadowMaskTexture;
${ContentDataLayout.glslStruct('ContentData')}
${ContentDataLayout.glslFetch('ContentData', 'u_contentEntries')}

vec3 sampleBackgroundSharp(vec2 uv) {
  return textureLod(backgroundTextureSharp, uv, 0.0).rgb;
}

vec3 sampleBackgroundBlurred(vec2 uv) {
  return textureLod(backgroundTextureBlurred, uv, 0.0).rgb;
}

vec3 faceColor(vec3 color) {
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  vec3 saturated = mix(vec3(luma), color, globals.face.x);
  vec3 leveled = clamp(globals.face.z + saturated * (globals.face.y - globals.face.z), vec3(0.0), vec3(1.0));
  float leveledLuma = dot(leveled, vec3(0.2126, 0.7152, 0.0722));
  return leveledLuma > globals.face.w ? leveled * (globals.face.w / max(leveledLuma, 0.0001)) : leveled;
}

vec3 keyLightColor(vec2 rimNormal, float inwardDistance, float bezelWidth) {
  if (globals.keyLight.w <= 0.0) {
    return vec3(0.0);
  }
  float lobe = smoothstep(globals.keyLight.z, 1.0, dot(rimNormal, globals.keyLight.xy));
  float band = 1.0 - smoothstep(0.0, max(globals.keyLight2.x * bezelWidth, 1.0), inwardDistance);
  return vec3(1.0 + globals.keyLight2.y) * globals.keyLight.w * lobe * band;
}

vec2 sampleSurfaceSlope(vec2 uv) {
  vec4 field = textureLod(displacementFieldTexture, uv, 0.0);
  return field.a > SDF_EPSILON ? field.xy / max(field.a, SDF_EPSILON) : vec2(0.0);
}

vec2 contentLocalPos(ContentData content, vec2 glassLocalPos) {
  return vec2(
    content.inverse0.x * glassLocalPos.x + content.inverse0.y * glassLocalPos.y + content.inverse0.z,
    content.inverse1.x * glassLocalPos.x + content.inverse1.y * glassLocalPos.y + content.inverse1.z
  );
}

vec4 sampleGlassContentAtlas(ContentData content, vec2 localPos) {
  vec2 copiedSize = vec2(content.inverse0.w, content.inverse1.w);
  if (
    any(lessThanEqual(copiedSize, vec2(0.0))) ||
    any(lessThanEqual(content.atlasRect.zw, vec2(0.0))) ||
    any(lessThan(localPos, vec2(0.0))) ||
    any(greaterThan(localPos, copiedSize))
  ) {
    return vec4(0.0);
  }
  vec2 atlasUv = content.atlasRect.xy + localPos * content.atlasRect.zw;
  vec4 contentColor = textureLod(glassContentTexture, atlasUv, 0.0);
  return vec4(contentColor.rgb, contentColor.a * clamp(content.opacity.x, 0.0, 1.0));
}

vec4 sampleGlassContentEntry(ContentData content, vec2 glassLocalRed, vec2 glassLocalGreen, vec2 glassLocalBlue, float contentMask) {
  if (contentMask <= 0.0) {
    return vec4(0.0);
  }
  vec4 contentRed = sampleGlassContentAtlas(content, contentLocalPos(content, glassLocalRed));
  vec4 contentGreen = sampleGlassContentAtlas(content, contentLocalPos(content, glassLocalGreen));
  vec4 contentBlue = sampleGlassContentAtlas(content, contentLocalPos(content, glassLocalBlue));
  float alpha = max(contentGreen.a, max(contentRed.a, contentBlue.a)) * contentMask;
  return vec4(vec3(contentRed.r, contentGreen.g, contentBlue.b), alpha);
}

vec2 refractedDisplacement(vec3 surfaceNormal, float ior, float height, float fillMask) {
  vec3 ray = refract(vec3(0.0, 0.0, -1.0), surfaceNormal, 1.0 / max(ior, 1.0001));
  return fillMask <= 0.0 ? vec2(0.0) : ray.xy / max(-ray.z, 0.0001) * height * globals.glass.y;
}

// HTML rendered into glass children is sampled from its own sharp atlas,
// refracted on its own, and layered over the glass.
vec3 applyGlassContent(vec3 interior, vec2 fragCoord, int shapeCount, float pixelWidth, vec2 offsetRed, vec2 offsetGreen, vec2 offsetBlue) {
  vec3 color = interior;
  for (int i = 0; i < shapeCount; i++) {
    ShapeData shape = fetchShapeData(i);
    int contentStart = int(shape.contentRange.x);
    int contentCount = int(shape.contentRange.y);
    if (contentCount == 0) {
      continue;
    }
    float contentBand = max(globals.shape.x, pixelWidth);
    float contentMask = 1.0 - smoothstep(contentBand, contentBand + pixelWidth, shapeDistance(shape, fragCoord));
    vec2 glassLocalRed = shapeLocalPos(shape, fragCoord + offsetRed);
    vec2 glassLocalGreen = shapeLocalPos(shape, fragCoord + offsetGreen);
    vec2 glassLocalBlue = shapeLocalPos(shape, fragCoord + offsetBlue);

    for (int contentOffset = 0; contentOffset < contentCount; contentOffset++) {
      vec4 contentLayer = sampleGlassContentEntry(
        fetchContentData(contentStart + contentOffset),
        glassLocalRed,
        glassLocalGreen,
        glassLocalBlue,
        contentMask
      );
      color = mix(color, contentLayer.rgb, contentLayer.a);
    }
  }
  return color;
}

${shadingConstants('glsl')}
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const float HALF_PI = 1.5707963267948966;

// Refracted backdrop of native glass: a nearly sharp layer (a 0.3 pt blur, taken
// as four bilinear taps) mixed with a softer one that large shapes lean on.
vec3 nativeBackdrop(vec2 uv, vec2 offsetPx, float bodyMix) {
  vec2 texel = vec2(1.0) / globals.canvas.xy;
  vec2 center = uv + offsetPx * texel;
  vec2 spread = SHARP_BLUR * globals.optics.y * texel;
  vec3 sharp = 0.25 * (
    sampleBackgroundSharp(center + spread * vec2(-1.0, -1.0)) +
    sampleBackgroundSharp(center + spread * vec2(1.0, -1.0)) +
    sampleBackgroundSharp(center + spread * vec2(-1.0, 1.0)) +
    sampleBackgroundSharp(center + spread * vec2(1.0, 1.0))
  );
  return mix(sharp, textureLod(displacementFieldTexture, center, 0.0).rgb, bodyMix);
}

// Very wide backdrop average (a 55 pt Gaussian): two rings of six taps in the
// wide blur, which is smooth enough to be sampled that sparsely.
vec3 nativeSpill(vec2 uv) {
  vec2 scale = SPILL_SIGMA * globals.optics.y / globals.canvas.xy;
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 12; i++) {
    float turn = float(i) * HALF_PI / 3.0;
    float radius = i % 2 == 0 ? 0.75 : 1.77;
    sum += sampleBackgroundBlurred(uv + radius * vec2(cos(turn), sin(turn)) * scale);
  }
  return sum / 12.0;
}

vec3 nativeTint(vec3 color) {
  vec3 base = mix(vec3(dot(color, LUMA)), color, globals.tintSlope.w);
  return clamp(mix(color, base * globals.tintSlope.xyz + globals.tintOffset.xyz, globals.tint.a), vec3(0.0), vec3(1.0));
}

// The glass macOS draws, with constants measured from it (see native-glass.ts).
// Distances are in points. Order: lens, face colour, tint, rim light, outline.
vec4 nativeGlass(vec2 uv, vec2 fragCoord, int shapeCount) {
  vec3 scene = sampleBackgroundSharp(uv);
  float opacity = clamp(globals.container.x, 0.0, 1.0);
  float pxPerPt = globals.optics.y;
  SdfSample field = sceneSdfSample(fragCoord, shapeCount, globals.shape.x);
  float depth = -field.distance / pxPerPt;
  float shadow = textureLod(shadowMaskTexture, uv, 0.0).a * globals.shadowColor.a;
  vec3 surroundings = mix(scene, globals.shadowColor.rgb, clamp(shadow, 0.0, 1.0));
  if (depth < -2.0) {
    return vec4(mix(scene, surroundings, opacity), 1.0);
  }

  // Lens: the rim of a sphere, strongest at the edge and flat past its height.
  float u = clamp(1.0 - depth / max(field.optics.y, SDF_EPSILON), 0.0, 1.0);
  float bend = 1.0 - sqrt(max(1.0 - u * u, 0.0));
  vec2 offsetPx = -field.gradient * field.optics.x * bend;
  float coverage = clamp(depth * pxPerPt + 0.5, 0.0, 1.0);
  if (globals.debug.x > 0.5) {
    vec3 debugColor = vec3(offsetPx * DEBUG_DISPLACEMENT_ENCODE_SCALE + vec2(0.5), 0.0);
    return vec4(mix(scene, debugColor, coverage * opacity), 1.0);
  }
  float growth = field.optics.z;
  float bodyMix = globals.optics.w + growth;
  vec3 backdrop = nativeBackdrop(uv, offsetPx, bodyMix);
  float dispersion = max(globals.glass.w, 0.0);
  if (dispersion > 0.0) {
    backdrop.x = nativeBackdrop(uv, offsetPx * (1.0 + dispersion), bodyMix).x;
    backdrop.z = nativeBackdrop(uv, offsetPx * (1.0 - dispersion), bodyMix).z;
  }
  // macOS mixes in what lies just outside, in the last point before the edge.
  float outer = globals.opticsEdge.x * clamp(1.0 - depth, 0.0, 1.0);
  if (outer > 0.0) {
    float v = clamp(1.0 - depth / globals.opticsEdge.y, 0.0, 1.0);
    vec2 outward = field.gradient * globals.opticsEdge.y * pxPerPt * (1.0 - sqrt(max(1.0 - v * v, 0.0)));
    backdrop = mix(backdrop, sampleBackgroundSharp(uv + outward / globals.canvas.xy), outer);
  }
  if (globals.optics.z != 0.0) {
    // Regular glass: lighten or darken by a wide blur that is not refracted.
    vec3 wide = sampleBackgroundBlurred(uv);
    vec3 extended = globals.optics.z > 0.0 ? max(backdrop, wide) : min(backdrop, wide);
    backdrop = mix(mix(backdrop, extended, EXTEND_SHARE), wide, WIDE_SHARE);
    if (growth > 0.0) {
      backdrop = mix(backdrop, nativeSpill(uv), growth * globals.opticsRim.w);
    }
  }

  float luma = max(dot(backdrop, LUMA), 0.0);
  float keep = 1.0 - field.optics.w * pow(luma, CAP_POWER);
  float level = (globals.face.z + luma * (globals.face.y - globals.face.z)) * keep;
  level = mix(level, 1.0, globals.opticsFace.x);
  vec4 lift = globals.opticsLift;
  level = level + growth * (lift.x + (lift.y + lift.z * level) * level);
  vec3 face = vec3(level) + (backdrop - vec3(luma)) * globals.opticsFace.y * keep * (1.0 + growth * lift.w);
  if (globals.opticsFace.z > 0.0) {
    float ring = sceneSdfSample(fragCoord - vec2(0.0, RING_OFFSET * pxPerPt), shapeCount, globals.shape.x).distance / pxPerPt;
    face = face * (1.0 - globals.opticsFace.z * exp(-ring * ring / RING_FALLOFF));
  }
  face = nativeTint(clamp(face, vec3(0.0), vec3(1.0)));

  // Rim light from above and below: a bright line on the edge and a glow inside it.
  float angle = acos(clamp(abs(field.gradient.y), 0.0, 1.0)) / HALF_PI;
  float line = globals.opticsGlow.w * clamp((LINE_WIDTH - depth) * pxPerPt + 0.5, 0.0, 1.0) * pow(1.0 - angle, LINE_POWER);
  float lobe = cos(min(angle * globals.opticsGlow.z, 1.0) * HALF_PI);
  float glow = max(globals.keyLight.w * exp(-max(depth, 0.0) / globals.opticsGlow.x) - globals.opticsGlow.y, 0.0) * lobe * lobe;
  vec3 lit = face * globals.opticsRim.x + vec3(dot(face, LUMA) * globals.opticsRim.y + globals.opticsRim.z);
  vec3 interior = mix(face, lit, line * globals.specular.w + glow);

  vec2 contentOffset = -field.gradient * globals.content.y * bend;
  interior = applyGlassContent(interior, fragCoord, shapeCount, 1.0, contentOffset, contentOffset, contentOffset);

  // Dark hairline just outside the edge, where the rim light is weakest.
  float side = sin(min(angle * HAIRLINE_SPREAD, 1.0) * HALF_PI);
  float strength = mix(side * side, 1.0, globals.opticsFace.w) * clamp(globals.specular.w, 0.0, 1.0);
  vec3 hairline = mix(surroundings, max(surroundings * (1.0 - globals.opticsEdge.z) - vec3(globals.opticsEdge.w), vec3(0.0)), strength);
  if (globals.optics.z >= 0.0) {
    hairline = nativeTint(hairline); // The tint covers it too, except on dark glass.
  }
  surroundings = mix(surroundings, hairline, clamp((depth + HAIRLINE_WIDTH) * pxPerPt + 0.5, 0.0, 1.0));
  return vec4(mix(scene, mix(surroundings, clamp(interior, vec3(0.0), vec3(1.0)), coverage), opacity), 1.0);
}

void main() {
  globals = loadGlobals();
  int shapeCount = int(globals.shape.z);
  vec2 fragCoord = v_uv * globals.canvas.xy;
  if (globals.optics.x > 0.5) {
    fragColor = nativeGlass(v_uv, fragCoord, shapeCount);
    return;
  }
  vec3 background = sampleBackgroundSharp(v_uv);
  float containerOpacity = clamp(globals.container.x, 0.0, 1.0);

  SdfSample sdfSample = sceneSdfSample(fragCoord, shapeCount, globals.shape.x);
  float distance = sdfSample.distance;
  float fillMask = 1.0 - smoothstep(0.0, 1.4, distance);
  vec2 gradient = sdfSample.gradient;
  float pixelWidth = max(fwidth(distance), 0.75);
  float specularDistanceUnitsPerPx = max(length(vec2(dFdx(distance), dFdy(distance))), SPECULAR_DISTANCE_SCALE_FLOOR);
  float specularDistancePx = distance / specularDistanceUnitsPerPx;
  float specularInwardDistancePx = max(-specularDistancePx, 0.0);
  float rimWidthPx = max(globals.specular.y, 0.0001);
  float specularOuterMask = 1.0 - smoothstep(0.0, SPECULAR_EDGE_FEATHER_PX, specularDistancePx);
  float specularInnerMask = 1.0 - smoothstep(rimWidthPx, rimWidthPx + SPECULAR_EDGE_FEATHER_PX, specularInwardDistancePx);
  float rimBandMask = specularOuterMask * specularInnerMask;
  vec2 rimNormal = gradient;
  vec2 lightDir = normalize(dot(globals.lighting.xy, globals.lighting.xy) > 0.0001 ? globals.lighting.xy : vec2(1.0, 0.0));
  vec2 mirroredLightDir = -lightDir;

  float bezelWidth = max(globals.shape.y, pixelWidth * 2.0);
  float inwardDistance = max(-distance, 0.0);
  float bezelProgress = clamp(inwardDistance / bezelWidth, 0.0, 1.0);
  vec2 profileResult = evaluateHeightProfile(globals.shape.w, bezelProgress);
  float profileHeight = profileResult.x * bezelWidth;
  float flatHeight = evaluateHeightProfile(globals.shape.w, 1.0).x * bezelWidth;
  float surfaceHeight = globals.glass.x + (inwardDistance > bezelWidth ? flatHeight : profileHeight);
  vec2 surfaceSlope = sampleSurfaceSlope(v_uv);

  vec3 surfaceNormal = normalize(vec3(surfaceSlope, 1.0));
  float dispersion = max(globals.glass.w, 0.0);
  float baseIor = max(globals.glass.z, 1.0001);
  vec2 displacementPxRed = refractedDisplacement(surfaceNormal, baseIor + dispersion, surfaceHeight, fillMask);
  vec2 displacementPxGreen = refractedDisplacement(surfaceNormal, baseIor, surfaceHeight, fillMask);
  vec2 displacementPxBlue = refractedDisplacement(surfaceNormal, baseIor - dispersion, surfaceHeight, fillMask);
  if (globals.debug.x > 0.5) {
    vec2 debugDisplacement = displacementPxGreen * DEBUG_DISPLACEMENT_ENCODE_SCALE + vec2(0.5);
    vec3 debugColor = mix(background, vec3(debugDisplacement, 0.0), fillMask);
    fragColor = vec4(mix(background, debugColor, containerOpacity), 1.0);
    return;
  }
  float contentBaseIor = max(globals.content.x, 1.0001);
  vec2 contentDisplacementPxRed = refractedDisplacement(surfaceNormal, contentBaseIor + dispersion, globals.content.y, fillMask);
  vec2 contentDisplacementPxGreen = refractedDisplacement(surfaceNormal, contentBaseIor, globals.content.y, fillMask);
  vec2 contentDisplacementPxBlue = refractedDisplacement(surfaceNormal, contentBaseIor - dispersion, globals.content.y, fillMask);
  vec2 refractedUvRed = v_uv + displacementPxRed / globals.canvas.xy;
  vec2 refractedUvGreen = v_uv + displacementPxGreen / globals.canvas.xy;
  vec2 refractedUvBlue = v_uv + displacementPxBlue / globals.canvas.xy;
  vec3 refractedColor = faceColor(vec3(
    sampleBackgroundBlurred(refractedUvRed).r,
    sampleBackgroundBlurred(refractedUvGreen).g,
    sampleBackgroundBlurred(refractedUvBlue).b
  ));
  vec2 reflectedUv = v_uv + rimNormal * globals.specularSecondary.z / globals.canvas.xy;
  vec3 reflectedColor = sampleBackgroundBlurred(reflectedUv);
  vec3 glass = mix(refractedColor, globals.tint.rgb, globals.tint.a);
  float refractedLuma = dot(refractedColor, vec3(0.2126, 0.7152, 0.0722));
  float reflectedLuma = dot(reflectedColor, vec3(0.2126, 0.7152, 0.0722));

  float reflectionPresence = smoothstep(0.2, 0.85, reflectedLuma);
  float refractionAcceptance = 1.0 - smoothstep(0.35, 0.85, refractedLuma);
  float reflectionBlend = reflectionPresence * refractionAcceptance;
  vec3 edgeSpecularColor = mix(refractedColor, reflectedColor, reflectionBlend);

  vec3 glassInterior = applyGlassContent(
    glass,
    fragCoord,
    shapeCount,
    pixelWidth,
    contentDisplacementPxRed,
    contentDisplacementPxGreen,
    contentDisplacementPxBlue
  );

  float primaryBandProgress = clamp(specularInwardDistancePx / max(rimWidthPx, SPECULAR_EDGE_FEATHER_PX), 0.0, 1.0);
  float oppositeBandProgress = primaryBandProgress;
  float primaryStrength = globals.specular.x - globals.specularSecondary.y * primaryBandProgress * primaryBandProgress;
  float oppositeStrength = globals.specularSecondary.x - globals.specularSecondary.y * oppositeBandProgress * oppositeBandProgress;
  float oppositeRimBandMask = rimBandMask;
  float rimSpecular = pow(max(dot(rimNormal, lightDir), 0.0), globals.specular.z);
  float mirroredRimSpecular = pow(max(dot(rimNormal, mirroredLightDir), 0.0), globals.specular.z);
  float primarySpecularOpacity = clamp(rimSpecular * primaryStrength, 0.0, 1.0);
  float oppositeSpecularOpacity = clamp(mirroredRimSpecular * oppositeStrength, 0.0, 1.0);
  float combinedRimSpecularOpacity = clamp(
    primarySpecularOpacity * rimBandMask + oppositeSpecularOpacity * oppositeRimBandMask,
    0.0,
    1.0
  );
  float whiteSpecularOpacity = combinedRimSpecularOpacity * globals.specular.w;
  float coloredEdgeOpacity = combinedRimSpecularOpacity;
  vec3 whiteSpecular = vec3(1.0) * whiteSpecularOpacity;

  vec3 color = background;
  if (fillMask > 0.0) {
    color = mix(color, glassInterior, fillMask);
    color = mix(color, edgeSpecularColor, coloredEdgeOpacity);
    color = color + whiteSpecular;
    color = color + keyLightColor(rimNormal, inwardDistance, bezelWidth) * fillMask;
  }
  fragColor = vec4(mix(background, color, containerOpacity), 1.0);
}
`

export const GL_METRICS_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
${SHADER_SHARED}
${BackdropMetricsBoundsLayout.glslStruct('MetricsBounds')}
${BackdropMetricsBoundsLayout.glslUniform('MetricsBounds', 'u_metricsBounds')}
uniform sampler2D blurredBackdrop;

void main() {
  globals = loadGlobals();
  MetricsBounds metricsBounds = loadMetricsBounds();
  int shapeCount = int(globals.shape.z);
  vec2 positionPx = mix(metricsBounds.bounds.xy, metricsBounds.bounds.zw, v_uv);
  bool insideCanvas =
    all(greaterThanEqual(positionPx, vec2(0.0))) &&
    all(lessThanEqual(positionPx, globals.canvas.xy));
  float distance = sceneSdfSample(positionPx, shapeCount, globals.shape.x).distance;
  bool isInterior = insideCanvas && distance <= -globals.shape.y;
  vec3 color = textureLod(blurredBackdrop, positionPx / globals.canvas.xy, 0.0).rgb;
  fragColor = vec4(color, isInterior ? 1.0 : 0.0);
}
`

export const GL_HTML_COMPOSITE_SHADER = /* glsl */ `${FRAGMENT_PRELUDE}
${HtmlCompositeParamsLayout.glslStruct('HtmlCompositeParams')}
${HtmlCompositeParamsLayout.glslUniform('HtmlCompositeParams', 'u_params')}
uniform sampler2D sceneTexture;
uniform sampler2D htmlTexture;

void main() {
  HtmlCompositeParams params = loadHtmlCompositeParams();
  vec4 sceneColor = textureLod(sceneTexture, v_uv, 0.0);
  vec2 fragCoord = v_uv * params.canvas.xy;
  vec2 localPos = vec2(
    params.inverse0.x * fragCoord.x + params.inverse0.y * fragCoord.y + params.inverse0.z,
    params.inverse1.x * fragCoord.x + params.inverse1.y * fragCoord.y + params.inverse1.z
  );
  vec2 copiedSize = vec2(params.inverse0.w, params.inverse1.w);
  if (
    any(lessThanEqual(params.canvas.zw, vec2(0.0))) ||
    any(lessThanEqual(copiedSize, vec2(0.0))) ||
    any(lessThan(localPos, vec2(0.0))) ||
    any(greaterThan(localPos, copiedSize))
  ) {
    fragColor = sceneColor;
    return;
  }
  vec4 htmlColor = textureLod(htmlTexture, localPos * params.canvas.zw, 0.0);
  float htmlAlpha = htmlColor.a * clamp(params.opacity.x, 0.0, 1.0);
  fragColor = vec4(mix(sceneColor.rgb, htmlColor.rgb, htmlAlpha), 1.0);
}
`

/** Shared by fragment passes that need the struct sources, for tests. */
export const GL_SHADER_SOURCES = {
  downsample: GL_DOWNSAMPLE_SHADER,
  upsample: GL_UPSAMPLE_SHADER,
  blur: GL_ADAPTIVE_BLUR_SHADER,
  displacement: GL_DISPLACEMENT_FIELD_SHADER,
  shadowMask: GL_SHADOW_MASK_SHADER,
  shadowComposite: GL_SHADOW_COMPOSITE_SHADER,
  glass: GL_GLASS_SHADER,
  metrics: GL_METRICS_SHADER,
  htmlComposite: GL_HTML_COMPOSITE_SHADER,
} as const
