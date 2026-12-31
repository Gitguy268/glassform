import { shadingConstants } from './native-glass'
import {
  BackdropMetricsBoundsLayout,
  BlurParamsLayout,
  ContentDataLayout,
  GlobalsLayout,
  HtmlCompositeParamsLayout,
  ShapeDataLayout,
  SubmersionCellDataLayout,
} from './renderer/shader-layouts'
import { cornerConstants } from './corner-smoothing'

const FULLSCREEN_VERTEX = /* wgsl */ `
struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vertexMain(@builtin(vertex_index) vertexIndex: u32) -> VertexOutput {
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -3.0),
    vec2f(-1.0, 1.0),
    vec2f(3.0, 1.0),
  );

  let position = positions[vertexIndex];
  var output: VertexOutput;
  output.position = vec4f(position, 0.0, 1.0);
  output.uv = vec2f(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  return output;
}
`

// Averages four source pixels into one lower-resolution pixel. This is safe for
// both opaque backdrop color and premultiplied displacement fields.
export const DOWNSAMPLE_SHADER = /* wgsl */ `
${FULLSCREEN_VERTEX}

@group(0) @binding(0) var downsampleSampler: sampler;
@group(0) @binding(1) var inputTexture: texture_2d<f32>;

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  let textureSize = vec2f(textureDimensions(inputTexture));
  let texel = 1.0 / max(textureSize, vec2f(1.0));
  let clampedUv = clamp(in.uv, vec2f(0.0), vec2f(1.0));

  return (
    textureSampleLevel(inputTexture, downsampleSampler, clampedUv + texel * vec2f(-0.5, -0.5), 0.0) +
    textureSampleLevel(inputTexture, downsampleSampler, clampedUv + texel * vec2f(0.5, -0.5), 0.0) +
    textureSampleLevel(inputTexture, downsampleSampler, clampedUv + texel * vec2f(-0.5, 0.5), 0.0) +
    textureSampleLevel(inputTexture, downsampleSampler, clampedUv + texel * vec2f(0.5, 0.5), 0.0)
  ) * 0.25;
}
`

// Upsamples a lower-resolution adaptive blur level using the pipeline sampler's
// linear filtering. Premultiplied fields stay premultiplied through this step.
export const UPSAMPLE_SHADER = /* wgsl */ `
${FULLSCREEN_VERTEX}

@group(0) @binding(0) var upsampleSampler: sampler;
@group(0) @binding(1) var inputTexture: texture_2d<f32>;

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  return textureSampleLevel(inputTexture, upsampleSampler, in.uv, 0.0);
}
`

// Copies or resolves an external texture into the core's render graph or final
// output texture. It uses a render pass instead of copyTextureToTexture so the
// destination only needs RENDER_ATTACHMENT usage, which is important when a host
// renderer owns the canvas texture.
export const TEXTURE_BLIT_SHADER = /* wgsl */ `
${FULLSCREEN_VERTEX}

@group(0) @binding(0) var blitSampler: sampler;
@group(0) @binding(1) var inputTexture: texture_2d<f32>;

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  return textureSampleLevel(inputTexture, blitSampler, in.uv, 0.0);
}
`

// Shared adaptive blur kernel for backdrop color and premultiplied displacement
// fields. The constants are generated from a sigma=3, 13-tap Gaussian over
// [-6..6]. Neighboring same-side taps are paired into one bilinear-filtered
// sample, so the shader keeps the shape of the dense kernel without paying for
// all 13 texture reads.
export const ADAPTIVE_BLUR_SHADER = /* wgsl */ `
${BlurParamsLayout.wgsl('BlurParams')}
${FULLSCREEN_VERTEX}

@group(0) @binding(0) var blurSampler: sampler;
@group(0) @binding(1) var inputTexture: texture_2d<f32>;
@group(0) @binding(2) var<uniform> blurParams: BlurParams;

const ADAPTIVE_BLUR_TAP_RADIUS: f32 = 6.0;
const ADAPTIVE_BLUR_CENTER_WEIGHT: f32 = 0.13702282;
const ADAPTIVE_BLUR_PAIR_OFFSETS: array<f32, 3> = array<f32, 3>(
  1.4584295,
  3.4039848,
  5.3518057,
);
const ADAPTIVE_BLUR_PAIR_WEIGHTS: array<f32, 3> = array<f32, 3>(
  0.23933733,
  0.1394403,
  0.052710965,
);

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  let textureSize = vec2f(textureDimensions(inputTexture));
  let blurStep =
    blurParams.params.xy /
    max(textureSize, vec2f(1.0)) *
    (blurParams.params.z / ADAPTIVE_BLUR_TAP_RADIUS);
  let clampedUv = clamp(in.uv, vec2f(0.0), vec2f(1.0));

  var color = textureSampleLevel(inputTexture, blurSampler, clampedUv, 0.0) * ADAPTIVE_BLUR_CENTER_WEIGHT;

  for (var i = 0u; i < 3u; i = i + 1u) {
    let offset = blurStep * ADAPTIVE_BLUR_PAIR_OFFSETS[i];
    let weight = ADAPTIVE_BLUR_PAIR_WEIGHTS[i];
    color =
      color +
      (
        textureSampleLevel(inputTexture, blurSampler, clamp(clampedUv + offset, vec2f(0.0), vec2f(1.0)), 0.0) +
        textureSampleLevel(inputTexture, blurSampler, clamp(clampedUv - offset, vec2f(0.0), vec2f(1.0)), 0.0)
      ) *
      weight;
  }

  return color;
}
`

// Shared SDF, profile, and fullscreen-triangle helpers used by the glass and
// metrics passes so both evaluate the same fused shape field.
const SHADER_SHARED = /* wgsl */ `
${GlobalsLayout.wgsl('Globals')}

${ShapeDataLayout.wgsl('ShapeData')}

${SubmersionCellDataLayout.wgsl('SubmersionCellData')}

struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

// Smooth union applies a conservative finite-band smooth-min profile after a normal gate.
// Nearly aligned normals are treated as duplicate or nested boundaries and fall
// back toward a hard union; diverging normals get the full blend radius so real
// corners can form a rounded transition. A per-shape submerged-area estimate can
// further scale that blend radius when one shape is mostly inside another
// shape's submersion region.
// globals.sdf.x toggles that normal gate; when disabled, every pair receives
// the full configured smoothing distance.
const SDF_EPSILON: f32 = 0.0001;
${cornerConstants('wgsl')}
const SDF_NORMAL_ANGLE_INV_PI: f32 = 0.3183098861837907;
const SDF_SMOOTH_UNION_DEPTH: f32 = 0.25;
const SDF_BLEND_SUPPORT_KERNEL_RADIUS: i32 = 2;
const DEBUG_DISPLACEMENT_ENCODE_SCALE: f32 = 0.01;
// Smooth blending can flatten the fused SDF so one distance unit covers
// more than one screen pixel. Specular is a screen-space rim effect, so it
// converts SDF distance back to pixels with derivatives and caps the correction
// when the local field becomes nearly flat.
const SPECULAR_DISTANCE_SCALE_FLOOR: f32 = 0.25;
// Width of the antialiased feather around the specular band edge in device
// pixels. This is separate from the configured specular band width.
const SPECULAR_EDGE_FEATHER_PX: f32 = 1.0;

// Keep the SDF value and its local normal together. The normal is used to decide
// when smoothing is a real edge-to-edge blend instead of an overlap artifact.
struct SdfSample {
  distance: f32,
  gradient: vec2f,
  submergedArea: f32,
  // Native lens values of the shape (strength, depth, growth, luma cap), blended like the normal.
  optics: vec4f,
};

struct SmoothUnionResult {
  distance: f32,
  leftWeight: f32,
  rightWeight: f32,
};

fn normalizeSdfGradient(gradient: vec2f) -> vec2f {
  let magnitude = length(gradient);
  if (magnitude < SDF_EPSILON) {
    return vec2f(0.0, -1.0);
  }
  return gradient / magnitude;
}

fn hardUnion(left: SdfSample, right: SdfSample) -> SdfSample {
  if (left.distance <= right.distance) {
    return left;
  }
  return right;
}

fn normalAngleGate(value: f32) -> f32 {
  let x = clamp(value, 0.0, 1.0);
  return clamp(x + x * x - x * x * x, 0.0, 1.0);
}

fn shapeLocalPos(shape: ShapeData, pos: vec2f) -> vec2f {
  return vec2f(
    shape.inverse0.x * pos.x + shape.inverse0.y * pos.y + shape.inverse0.z,
    shape.inverse1.x * pos.x + shape.inverse1.y * pos.y + shape.inverse1.z,
  );
}

// Signed distance estimate to the corner |x/ex|^px + |y/ey|^py = 1 (exact for arcs) and its normal.
fn cornerSample(q: vec2f, extent: vec2f, exponent: vec2f) -> vec3f {
  let a = max(q, vec2f(0.0)) / extent;
  let mean = 0.5 * (exponent.x + exponent.y);
  let sum = max(pow(a.x, exponent.x) + pow(a.y, exponent.y), 0.000001);
  let f = pow(sum, 1.0 / mean);
  let slope = f / (mean * sum) * exponent * pow(a, exponent - vec2f(1.0)) / extent;
  let steepness = max(length(slope), 0.000001);
  return vec3f((f - 1.0) / steepness, slope / steepness);
}

// CPU hit testing uses the same outline in renderer/interaction.ts.
fn sdSmoothRoundRect(edge: vec2f, radius: f32, smoothing: vec2f) -> f32 {
  let both = smoothing.x * smoothing.y;
  let extent = radius * (vec2f(1.0 + CORNER_EXTENT_BOTH * both) + CORNER_EXTENT_GAIN * smoothing);
  let q = edge + extent;
  if (min(q.x, q.y) <= 0.0) {
    return max(edge.x, edge.y);
  }
  let exponent = vec2f(2.0 + CORNER_EXPONENT_BOTH * both) + CORNER_EXPONENT_GAIN * smoothing + CORNER_EXPONENT_OTHER * smoothing.yx;
  var estimate = cornerSample(q, extent, exponent);
  if (max(smoothing.x, smoothing.y) <= 0.0) {
    return estimate.x;
  }
  // Walk to the curve and measure the straight distance, so the lens keeps its
  // depth around smoothed corners.
  var foot = q;
  for (var i = 0; i < 2; i = i + 1) {
    foot = foot - estimate.x * estimate.yz;
    estimate = cornerSample(foot, extent, exponent);
  }
  foot = foot - estimate.x * estimate.yz;
  let a = q / extent;
  return select(-1.0, 1.0, pow(a.x, exponent.x) + pow(a.y, exponent.y) > 1.0) * distance(q, foot);
}

// Direction macOS bends and lights the glass along: straight out from the sides
// and fanning out across the corner box, which equals the outline's normal on
// arcs. Large regular glass turns it halfway to the line from the centre.
fn roundRectNormal(centered: vec2f, halfSize: vec2f, radius: f32, smoothing: vec2f, fan: f32) -> vec2f {
  let side = select(vec2f(-1.0), vec2f(1.0), centered >= vec2f(0.0));
  let reach = radius * (1.0 + CORNER_REACH_GAIN * min(smoothing.x, smoothing.y));
  let q = abs(centered) - halfSize + vec2f(reach);
  let corner = side * normalize(max(q, vec2f(SDF_EPSILON)));
  let straight = select(vec2f(0.0, side.y), vec2f(side.x, 0.0), q.x >= q.y);
  return mix(select(corner, straight, min(q.x, q.y) <= 0.0), centered / halfSize, fan);
}

// Distance (x) and normal (yz) of one shape in device pixels.
fn shapeField(shape: ShapeData, localPos: vec2f) -> vec3f {
  let halfSize = shape.geometry.xy;
  let edge = abs(localPos - halfSize) - halfSize;
  let normal = roundRectNormal(localPos - halfSize, halfSize, shape.inverse1.w, shape.geometry.zw, shape.contentRange.z);
  return vec3f(
    sdSmoothRoundRect(edge, shape.inverse1.w, shape.geometry.zw) * shape.inverse0.w,
    normalizeSdfGradient(vec2f(
      dot(vec2f(shape.inverse0.x, shape.inverse1.x), normal),
      dot(vec2f(shape.inverse0.y, shape.inverse1.y), normal),
    )),
  );
}

fn shapeDistance(shape: ShapeData, pos: vec2f) -> f32 {
  return shapeField(shape, shapeLocalPos(shape, pos)).x;
}

fn submersionGridValue(shape: ShapeData, x: i32, y: i32, columns: u32, rows: u32) -> f32 {
  let clampedX = u32(clamp(x, 0, i32(columns) - 1));
  let clampedY = u32(clamp(y, 0, i32(rows) - 1));
  let cellIndex = u32(round(shape.submersionGrid.x)) + clampedY * columns + clampedX;
  let packedValues = submersionCells[cellIndex / 4u].values;
  return packedValues[cellIndex % 4u];
}

fn submersionGridCutoffWeight(offset: f32, kernelRadius: i32) -> f32 {
  let radius = f32(kernelRadius) + 0.5;
  let t = clamp((radius - abs(offset)) * 2.0, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

fn submersionGridGaussianWeight(offset: vec2f, kernelRadius: i32) -> f32 {
  return exp(-0.5 * dot(offset, offset)) *
    submersionGridCutoffWeight(offset.x, kernelRadius) *
    submersionGridCutoffWeight(offset.y, kernelRadius);
}

fn shapeSubmergedArea(shape: ShapeData, localPos: vec2f) -> f32 {
  if (globals.sdfParams0.x <= 0.5) {
    return 0.0;
  }

  let size = max(shape.geometry.xy * 2.0, vec2f(SDF_EPSILON));
  let uv = clamp(localPos / size, vec2f(0.0), vec2f(1.0));
  let columns = max(u32(round(shape.submersionGrid.y)), 1u);
  let rows = max(u32(round(shape.submersionGrid.z)), 1u);
  let gridCoord = uv * vec2f(f32(columns), f32(rows)) - vec2f(0.5);
  let center = vec2i(floor(gridCoord + vec2f(0.5)));
  let kernelRadius = SDF_BLEND_SUPPORT_KERNEL_RADIUS;
  var weightedSum = 0.0;
  var weightSum = 0.0;

  for (var offsetY = -2; offsetY <= 2; offsetY += 1) {
    for (var offsetX = -2; offsetX <= 2; offsetX += 1) {
      if (abs(offsetX) > kernelRadius || abs(offsetY) > kernelRadius) {
        continue;
      }
      let cell = center + vec2i(offsetX, offsetY);
      let offset = vec2f(cell) - gridCoord;
      let weight = submersionGridGaussianWeight(offset, kernelRadius);
      weightedSum += submersionGridValue(shape, cell.x, cell.y, columns, rows) * weight;
      weightSum += weight;
    }
  }

  if (weightSum <= SDF_EPSILON) {
    return submersionGridValue(shape, center.x, center.y, columns, rows);
  }

  return weightedSum / weightSum;
}

fn shapeSdfSample(shape: ShapeData, pos: vec2f) -> SdfSample {
  let localPos = shapeLocalPos(shape, pos);
  let field = shapeField(shape, localPos);
  return SdfSample(field.x, field.yz, shapeSubmergedArea(shape, localPos), shape.optics);
}

fn normalGateForSamples(left: SdfSample, right: SdfSample) -> f32 {
  let normalAlignment = clamp(dot(left.gradient, right.gradient), -1.0, 1.0);
  var normalGate = 1.0;
  if (globals.sdf.x > 0.5) {
    let normalizedAngle = acos(normalAlignment) * SDF_NORMAL_ANGLE_INV_PI;
    normalGate = normalAngleGate(normalizedAngle);
  }
  return normalGate;
}

fn smoothUnionWeight(left: SdfSample, right: SdfSample, blendDistance: f32) -> f32 {
  return clamp(0.5 + 0.5 * (right.distance - left.distance) / max(blendDistance, SDF_EPSILON), 0.0, 1.0);
}

fn hardUnionResult(leftDistance: f32, rightDistance: f32) -> SmoothUnionResult {
  if (leftDistance <= rightDistance) {
    return SmoothUnionResult(leftDistance, 1.0, 0.0);
  }

  return SmoothUnionResult(rightDistance, 0.0, 1.0);
}

fn finiteSmoothUnionResult(
  leftDistance: f32,
  rightDistance: f32,
  correction: f32,
  correctionDerivative: f32,
) -> SmoothUnionResult {
  let leftIsMin = leftDistance <= rightDistance;
  let leftWeight = select(correctionDerivative, 1.0 - correctionDerivative, leftIsMin);
  return SmoothUnionResult(
    min(leftDistance, rightDistance) - correction,
    leftWeight,
    1.0 - leftWeight,
  );
}

fn conservativeSmoothUnionResult(leftDistance: f32, rightDistance: f32, blendDistance: f32) -> SmoothUnionResult {
  let k = max(blendDistance, SDF_EPSILON);
  let progress = clamp(1.0 - abs(leftDistance - rightDistance) / k, 0.0, 1.0);
  if (progress <= SDF_EPSILON) {
    return hardUnionResult(leftDistance, rightDistance);
  }

  let acceleration = clamp(globals.sdfParams0.y, 0.0, 1.0);
  let inverseProgress = 1.0 - progress;
  let remappedProgress = clamp(
    progress - acceleration * progress * inverseProgress * inverseProgress,
    0.0,
    1.0,
  );
  let remapDerivative = 1.0 - acceleration * (
    inverseProgress * inverseProgress -
    2.0 * progress * inverseProgress
  );
  let correction = k * SDF_SMOOTH_UNION_DEPTH * remappedProgress * remappedProgress;
  let derivative = clamp(2.0 * SDF_SMOOTH_UNION_DEPTH * remappedProgress * remapDerivative, 0.0, 1.0);
  return finiteSmoothUnionResult(leftDistance, rightDistance, correction, derivative);
}

fn smoothUnionResult(leftDistance: f32, rightDistance: f32, blendDistance: f32) -> SmoothUnionResult {
  return conservativeSmoothUnionResult(leftDistance, rightDistance, blendDistance);
}

fn smoothstep01(value: f32) -> f32 {
  let x = clamp(value, 0.0, 1.0);
  return x * x * (3.0 - 2.0 * x);
}

fn submergedAreaKScale(submergedArea: f32) -> f32 {
  if (globals.sdfParams0.x <= 0.5) {
    return 1.0;
  }

  let area = clamp(submergedArea, 0.0, 1.0);
  return 1.0 - smoothstep01(area);
}

fn smoothUnion(
  left: SdfSample,
  right: SdfSample,
  smoothing: f32,
  normalGate: f32,
) -> SdfSample {
  let baseBlendDistance = smoothing * normalGate;

  if (baseBlendDistance <= SDF_EPSILON) {
    return hardUnion(left, right);
  }

  let baseH = smoothUnionWeight(left, right, baseBlendDistance);
  let submergedArea = mix(right.submergedArea, left.submergedArea, baseH);
  let kScale = submergedAreaKScale(submergedArea);
  let blendDistance = baseBlendDistance * kScale;

  if (blendDistance <= SDF_EPSILON) {
    return hardUnion(left, right);
  }

  let unionResult = smoothUnionResult(left.distance, right.distance, blendDistance);
  return SdfSample(
    unionResult.distance,
    normalizeSdfGradient(left.gradient * unionResult.leftWeight + right.gradient * unionResult.rightWeight),
    submergedArea,
    left.optics * unionResult.leftWeight + right.optics * unionResult.rightWeight,
  );
}

fn sceneSdfSample(pos: vec2f, shapeCount: u32, smoothing: f32) -> SdfSample {
  var result = SdfSample(1e5, vec2f(0.0, -1.0), 0.0, vec4f(0.0));
  var found = false;

  for (var i = 0u; i < shapeCount; i = i + 1u) {
    let nextSample = shapeSdfSample(shapes[i], pos);
    if (!found) {
      result = nextSample;
      found = true;
    } else {
      let centerNormalGate = normalGateForSamples(result, nextSample);
      result = smoothUnion(result, nextSample, smoothing, centerNormalGate);
    }
  }

  return result;
}

fn smootherstep(value: f32) -> f32 {
  let x = clamp(value, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

fn smootherstepDerivative(value: f32) -> f32 {
  let x = clamp(value, 0.0, 1.0);
  return 30.0 * x * x * (x * (x - 2.0) + 1.0);
}

fn convexSquircle(x: f32) -> vec2f {
  let u = 1.0 - clamp(x, 0.0, 1.0);
  let inside = max(1.0 - pow(u, 4.0), 0.0001);
  let height = sqrt(inside);
  let derivative = 2.0 * pow(u, 3.0) / sqrt(inside);
  return vec2f(height, derivative);
}

fn concaveCircle(x: f32) -> vec2f {
  let squircle = convexSquircle(x);
  return vec2f(1.0 - squircle.x, -squircle.y);
}

fn evaluateHeightProfile(profileIndex: f32, x: f32) -> vec2f {
  if (profileIndex < 0.5) {
    return convexSquircle(x);
  }

  if (profileIndex < 1.5) {
    return concaveCircle(x);
  }

  let convex = convexSquircle(x);
  let concave = concaveCircle(x);
  let blend = smootherstep(x);
  let blendDerivative = smootherstepDerivative(x);
  let height = mix(convex.x, concave.x, blend);
  let derivative = mix(convex.y, concave.y, blend) + (concave.x - convex.x) * blendDerivative;
  return vec2f(height, derivative);
}

@vertex
fn vertexMain(@builtin(vertex_index) vertexIndex: u32) -> VertexOutput {
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -3.0),
    vec2f(-1.0, 1.0),
    vec2f(3.0, 1.0),
  );

  let position = positions[vertexIndex];
  var output: VertexOutput;
  output.position = vec4f(position, 0.0, 1.0);
  output.uv = vec2f(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  return output;
}
`

// Writes the container's surface field before the main glass pass. The field is
// premultiplied by fill weight so blur kernels can cross the glass edge without
// leaking invalid vectors from outside the shape.
export const DISPLACEMENT_FIELD_SHADER = /* wgsl */ `
${SHADER_SHARED}

@group(0) @binding(0) var<uniform> globals: Globals;
@group(0) @binding(1) var<storage, read> shapes: array<ShapeData>;
@group(0) @binding(2) var<storage, read> submersionCells: array<SubmersionCellData>;

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  let shapeCount = u32(globals.shape.z);
  let fragCoord = in.uv * globals.canvas.xy;
  let sdfSample = sceneSdfSample(fragCoord, shapeCount, globals.shape.x);
  let distance = sdfSample.distance;
  let fillMask = 1.0 - smoothstep(0.0, 1.4, distance);
  let pixelWidth = max(fwidth(distance), 0.75);
  let bezelWidth = max(globals.shape.y, pixelWidth * 2.0);
  let inwardDistance = max(-distance, 0.0);
  let bezelProgress = clamp(inwardDistance / bezelWidth, 0.0, 1.0);
  let surfaceDerivative = select(
    evaluateHeightProfile(globals.shape.w, bezelProgress).y,
    0.0,
    inwardDistance > bezelWidth,
  );
  let clampedSlope = min(surfaceDerivative, tan(1.4835298));
  let surfaceSlope = sdfSample.gradient * clampedSlope;

  return vec4f(surfaceSlope * fillMask, 0.0, fillMask);
}
`

// Writes a sharp alpha mask for the container's offset SDF silhouette. The
// renderer blurs this mask with the shared adaptive blur pipeline before
// compositing it under the glass.
export const SHADOW_MASK_SHADER = /* wgsl */ `
${SHADER_SHARED}

@group(0) @binding(0) var<uniform> globals: Globals;
@group(0) @binding(1) var<storage, read> shapes: array<ShapeData>;
@group(0) @binding(2) var<storage, read> submersionCells: array<SubmersionCellData>;

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  let shapeCount = u32(globals.shape.z);
  let fragCoord = in.uv * globals.canvas.xy;
  let shadowCoord = fragCoord - globals.shadow.xy;
  let field = sceneSdfSample(shadowCoord, shapeCount, globals.shape.x);
  let distance = field.distance - globals.shadow.z;
  let pixelWidth = max(fwidth(distance), 0.75);
  let alpha = 1.0 - smoothstep(0.0, pixelWidth, distance);

  return vec4f(0.0, 0.0, 0.0, alpha * (globals.opticsShadow.x + globals.opticsShadow.y * field.optics.z));
}
`

// Composites a blurred shadow mask over the current scene. This happens before
// the glass pass so the glass itself samples the pre-shadow backdrop while later
// containers still see shadows from earlier containers.
export const SHADOW_COMPOSITE_SHADER = /* wgsl */ `
${GlobalsLayout.wgsl('Globals')}
${FULLSCREEN_VERTEX}

@group(0) @binding(0) var shadowSampler: sampler;
@group(0) @binding(1) var sceneTexture: texture_2d<f32>;
@group(0) @binding(2) var shadowMaskTexture: texture_2d<f32>;
@group(0) @binding(3) var<uniform> globals: Globals;

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  let sceneColor = textureSampleLevel(sceneTexture, shadowSampler, in.uv, 0.0);
  let shadowMask = textureSampleLevel(shadowMaskTexture, shadowSampler, in.uv, 0.0).a;
  let containerOpacity = clamp(globals.container.x, 0.0, 1.0);
  let shadowOpacity = clamp(shadowMask * globals.shadowColor.a * containerOpacity, 0.0, 1.0);
  let color = mix(sceneColor.rgb, globals.shadowColor.rgb, shadowOpacity);

  return vec4f(color, sceneColor.a);
}
`

// Used by the main glass render pass. This shades the fused glass containers,
// sampling the sharp and blurred backdrop textures for refraction, reflection, and highlights.
export const GLASS_SHADER = /* wgsl */ `
${SHADER_SHARED}

@group(0) @binding(0) var<uniform> globals: Globals;
@group(0) @binding(1) var<storage, read> shapes: array<ShapeData>;
@group(0) @binding(2) var<storage, read> submersionCells: array<SubmersionCellData>;
@group(0) @binding(3) var backgroundSampler: sampler;
@group(0) @binding(4) var backgroundTextureSharp: texture_2d<f32>;
@group(0) @binding(5) var backgroundTextureBlurred: texture_2d<f32>;
@group(0) @binding(6) var glassContentTexture: texture_2d<f32>;

${ContentDataLayout.wgsl('ContentData')}

@group(0) @binding(7) var<storage, read> contentEntries: array<ContentData>;
// Native glass has an analytic lens, so this slot carries its softer backdrop layer instead.
@group(0) @binding(8) var displacementFieldTexture: texture_2d<f32>;
@group(0) @binding(9) var shadowMaskTexture: texture_2d<f32>;

fn sampleBackgroundSharp(uv: vec2f) -> vec3f {
  return textureSampleLevel(backgroundTextureSharp, backgroundSampler, uv, 0.0).rgb;
}

fn sampleBackgroundBlurred(uv: vec2f) -> vec3f {
  return textureSampleLevel(backgroundTextureBlurred, backgroundSampler, uv, 0.0).rgb;
}

// Native-style face colour: saturation, then a black/white level remap.
fn faceColor(color: vec3f) -> vec3f {
  let luma = dot(color, vec3f(0.2126, 0.7152, 0.0722));
  let saturated = mix(vec3f(luma), color, globals.face.x);
  let leveled = clamp(globals.face.z + saturated * (globals.face.y - globals.face.z), vec3f(0.0), vec3f(1.0));
  // Native dark glass caps the face luminance (inputFaceColorMatrixMaxLuma).
  let leveledLuma = dot(leveled, vec3f(0.2126, 0.7152, 0.0722));
  return select(leveled, leveled * (globals.face.w / max(leveledLuma, 0.0001)), leveledLuma > globals.face.w);
}

// Broad key-light highlight inside the bezel, lobed around keyLight.xy.
fn keyLightColor(rimNormal: vec2f, inwardDistance: f32, bezelWidth: f32) -> vec3f {
  if (globals.keyLight.w <= 0.0) {
    return vec3f(0.0);
  }
  let lobe = smoothstep(globals.keyLight.z, 1.0, dot(rimNormal, globals.keyLight.xy));
  let band = 1.0 - smoothstep(0.0, max(globals.keyLight2.x * bezelWidth, 1.0), inwardDistance);
  return vec3f(1.0 + globals.keyLight2.y) * globals.keyLight.w * lobe * band;
}

fn sampleSurfaceSlope(uv: vec2f) -> vec2f {
  let field = textureSampleLevel(displacementFieldTexture, backgroundSampler, uv, 0.0);
  return select(vec2f(0.0), field.xy / max(field.a, SDF_EPSILON), field.a > SDF_EPSILON);
}

fn contentLocalPos(content: ContentData, glassLocalPos: vec2f) -> vec2f {
  return vec2f(
    content.inverse0.x * glassLocalPos.x + content.inverse0.y * glassLocalPos.y + content.inverse0.z,
    content.inverse1.x * glassLocalPos.x + content.inverse1.y * glassLocalPos.y + content.inverse1.z,
  );
}

fn sampleGlassContentAtlas(content: ContentData, localPos: vec2f) -> vec4f {
  let copiedSize = vec2f(content.inverse0.w, content.inverse1.w);
  if (
    any(copiedSize <= vec2f(0.0)) ||
    any(content.atlasRect.zw <= vec2f(0.0)) ||
    any(localPos < vec2f(0.0)) ||
    any(localPos > copiedSize)
  ) {
    return vec4f(0.0);
  }

  let atlasUv = content.atlasRect.xy + localPos * content.atlasRect.zw;
  let contentColor = textureSampleLevel(glassContentTexture, backgroundSampler, atlasUv, 0.0);
  return vec4f(contentColor.rgb, contentColor.a * clamp(content.opacity.x, 0.0, 1.0));
}

fn sampleGlassContentEntry(
  content: ContentData,
  glassLocalRed: vec2f,
  glassLocalGreen: vec2f,
  glassLocalBlue: vec2f,
  contentMask: f32,
) -> vec4f {
  if (contentMask <= 0.0) {
    return vec4f(0.0);
  }

  let contentRed = sampleGlassContentAtlas(content, contentLocalPos(content, glassLocalRed));
  let contentGreen = sampleGlassContentAtlas(content, contentLocalPos(content, glassLocalGreen));
  let contentBlue = sampleGlassContentAtlas(content, contentLocalPos(content, glassLocalBlue));
  let alpha = max(contentGreen.a, max(contentRed.a, contentBlue.a)) * contentMask;
  return vec4f(vec3f(contentRed.r, contentGreen.g, contentBlue.b), alpha);
}

// HTML rendered into glass children is sampled from its own sharp atlas,
// refracted on its own, and layered over the glass.
fn applyGlassContent(
  interior: vec3f,
  fragCoord: vec2f,
  shapeCount: u32,
  pixelWidth: f32,
  offsetRed: vec2f,
  offsetGreen: vec2f,
  offsetBlue: vec2f,
) -> vec3f {
  var color = interior;
  for (var i = 0u; i < shapeCount; i = i + 1u) {
    let shape = shapes[i];
    let contentStart = u32(shape.contentRange.x);
    let contentCount = u32(shape.contentRange.y);
    if (contentCount == 0u) {
      continue;
    }
    let contentBand = max(globals.shape.x, pixelWidth);
    let contentMask = 1.0 - smoothstep(contentBand, contentBand + pixelWidth, shapeDistance(shape, fragCoord));
    let glassLocalRed = shapeLocalPos(shape, fragCoord + offsetRed);
    let glassLocalGreen = shapeLocalPos(shape, fragCoord + offsetGreen);
    let glassLocalBlue = shapeLocalPos(shape, fragCoord + offsetBlue);

    for (var contentOffset = 0u; contentOffset < contentCount; contentOffset = contentOffset + 1u) {
      let contentLayer = sampleGlassContentEntry(
        contentEntries[contentStart + contentOffset],
        glassLocalRed,
        glassLocalGreen,
        glassLocalBlue,
        contentMask,
      );
      color = mix(color, contentLayer.rgb, contentLayer.a);
    }
  }
  return color;
}

${shadingConstants('wgsl')}
const LUMA: vec3f = vec3f(0.2126, 0.7152, 0.0722);
const HALF_PI: f32 = 1.5707963267948966;

// Refracted backdrop of native glass: a nearly sharp layer (a 0.3 pt blur, taken
// as four bilinear taps) mixed with a softer one that large shapes lean on.
fn nativeBackdrop(uv: vec2f, offsetPx: vec2f, bodyMix: f32) -> vec3f {
  let texel = vec2f(1.0) / globals.canvas.xy;
  let center = uv + offsetPx * texel;
  let spread = SHARP_BLUR * globals.optics.y * texel;
  let sharp = 0.25 * (
    sampleBackgroundSharp(center + spread * vec2f(-1.0, -1.0)) +
    sampleBackgroundSharp(center + spread * vec2f(1.0, -1.0)) +
    sampleBackgroundSharp(center + spread * vec2f(-1.0, 1.0)) +
    sampleBackgroundSharp(center + spread * vec2f(1.0, 1.0))
  );
  return mix(sharp, textureSampleLevel(displacementFieldTexture, backgroundSampler, center, 0.0).rgb, bodyMix);
}

// Very wide backdrop average (a 55 pt Gaussian): two rings of six taps in the
// wide blur, which is smooth enough to be sampled that sparsely.
fn nativeSpill(uv: vec2f) -> vec3f {
  let scale = SPILL_SIGMA * globals.optics.y / globals.canvas.xy;
  var sum = vec3f(0.0);
  for (var i = 0; i < 12; i = i + 1) {
    let turn = f32(i) * HALF_PI / 3.0;
    let radius = select(1.77, 0.75, i % 2 == 0);
    sum = sum + sampleBackgroundBlurred(uv + radius * vec2f(cos(turn), sin(turn)) * scale);
  }
  return sum / 12.0;
}

fn nativeTint(color: vec3f) -> vec3f {
  let base = mix(vec3f(dot(color, LUMA)), color, globals.tintSlope.w);
  return clamp(mix(color, base * globals.tintSlope.xyz + globals.tintOffset.xyz, globals.tint.a), vec3f(0.0), vec3f(1.0));
}

// The glass macOS draws, with constants measured from it (see native-glass.ts).
// Distances are in points. Order: lens, face colour, tint, rim light, outline.
fn nativeGlass(uv: vec2f, fragCoord: vec2f, shapeCount: u32) -> vec4f {
  let scene = sampleBackgroundSharp(uv);
  let opacity = clamp(globals.container.x, 0.0, 1.0);
  let pxPerPt = globals.optics.y;
  let field = sceneSdfSample(fragCoord, shapeCount, globals.shape.x);
  let depth = -field.distance / pxPerPt;
  let shadow = textureSampleLevel(shadowMaskTexture, backgroundSampler, uv, 0.0).a * globals.shadowColor.a;
  var surroundings = mix(scene, globals.shadowColor.rgb, clamp(shadow, 0.0, 1.0));
  if (depth < -2.0) {
    return vec4f(mix(scene, surroundings, opacity), 1.0);
  }

  // Lens: the rim of a sphere, strongest at the edge and flat past its height.
  let u = clamp(1.0 - depth / max(field.optics.y, SDF_EPSILON), 0.0, 1.0);
  let bend = 1.0 - sqrt(max(1.0 - u * u, 0.0));
  let offsetPx = -field.gradient * field.optics.x * bend;
  let coverage = clamp(depth * pxPerPt + 0.5, 0.0, 1.0);
  if (globals.debug.x > 0.5) {
    let debugColor = vec3f(offsetPx * DEBUG_DISPLACEMENT_ENCODE_SCALE + vec2f(0.5), 0.0);
    return vec4f(mix(scene, debugColor, coverage * opacity), 1.0);
  }
  let growth = field.optics.z;
  let bodyMix = globals.optics.w + growth;
  var backdrop = nativeBackdrop(uv, offsetPx, bodyMix);
  let dispersion = max(globals.glass.w, 0.0);
  if (dispersion > 0.0) {
    backdrop.x = nativeBackdrop(uv, offsetPx * (1.0 + dispersion), bodyMix).x;
    backdrop.z = nativeBackdrop(uv, offsetPx * (1.0 - dispersion), bodyMix).z;
  }
  // macOS mixes in what lies just outside, in the last point before the edge.
  let outer = globals.opticsEdge.x * clamp(1.0 - depth, 0.0, 1.0);
  if (outer > 0.0) {
    let v = clamp(1.0 - depth / globals.opticsEdge.y, 0.0, 1.0);
    let outward = field.gradient * globals.opticsEdge.y * pxPerPt * (1.0 - sqrt(max(1.0 - v * v, 0.0)));
    backdrop = mix(backdrop, sampleBackgroundSharp(uv + outward / globals.canvas.xy), outer);
  }
  if (globals.optics.z != 0.0) {
    // Regular glass: lighten or darken by a wide blur that is not refracted.
    let wide = sampleBackgroundBlurred(uv);
    let extended = select(min(backdrop, wide), max(backdrop, wide), globals.optics.z > 0.0);
    backdrop = mix(mix(backdrop, extended, EXTEND_SHARE), wide, WIDE_SHARE);
    if (growth > 0.0) {
      backdrop = mix(backdrop, nativeSpill(uv), growth * globals.opticsRim.w);
    }
  }

  let luma = max(dot(backdrop, LUMA), 0.0);
  let keep = 1.0 - field.optics.w * pow(luma, CAP_POWER);
  var level = (globals.face.z + luma * (globals.face.y - globals.face.z)) * keep;
  level = mix(level, 1.0, globals.opticsFace.x);
  let lift = globals.opticsLift;
  level = level + growth * (lift.x + (lift.y + lift.z * level) * level);
  var face = vec3f(level) + (backdrop - vec3f(luma)) * globals.opticsFace.y * keep * (1.0 + growth * lift.w);
  if (globals.opticsFace.z > 0.0) {
    let ring = sceneSdfSample(fragCoord - vec2f(0.0, RING_OFFSET * pxPerPt), shapeCount, globals.shape.x).distance / pxPerPt;
    face = face * (1.0 - globals.opticsFace.z * exp(-ring * ring / RING_FALLOFF));
  }
  face = nativeTint(clamp(face, vec3f(0.0), vec3f(1.0)));

  // Rim light from above and below: a bright line on the edge and a glow inside it.
  let angle = acos(clamp(abs(field.gradient.y), 0.0, 1.0)) / HALF_PI;
  let line = globals.opticsGlow.w * clamp((LINE_WIDTH - depth) * pxPerPt + 0.5, 0.0, 1.0) * pow(1.0 - angle, LINE_POWER);
  let lobe = cos(min(angle * globals.opticsGlow.z, 1.0) * HALF_PI);
  let glow = max(globals.keyLight.w * exp(-max(depth, 0.0) / globals.opticsGlow.x) - globals.opticsGlow.y, 0.0) * lobe * lobe;
  let lit = face * globals.opticsRim.x + vec3f(dot(face, LUMA) * globals.opticsRim.y + globals.opticsRim.z);
  var interior = mix(face, lit, line * globals.specular.w + glow);

  let contentOffset = -field.gradient * globals.content.y * bend;
  interior = applyGlassContent(interior, fragCoord, shapeCount, 1.0, contentOffset, contentOffset, contentOffset);

  // Dark hairline just outside the edge, where the rim light is weakest.
  let side = sin(min(angle * HAIRLINE_SPREAD, 1.0) * HALF_PI);
  let strength = mix(side * side, 1.0, globals.opticsFace.w) * clamp(globals.specular.w, 0.0, 1.0);
  var hairline = mix(surroundings, max(surroundings * (1.0 - globals.opticsEdge.z) - vec3f(globals.opticsEdge.w), vec3f(0.0)), strength);
  if (globals.optics.z >= 0.0) {
    hairline = nativeTint(hairline); // The tint covers it too, except on dark glass.
  }
  surroundings = mix(surroundings, hairline, clamp((depth + HAIRLINE_WIDTH) * pxPerPt + 0.5, 0.0, 1.0));
  return vec4f(mix(scene, mix(surroundings, clamp(interior, vec3f(0.0), vec3f(1.0)), coverage), opacity), 1.0);
}

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  let shapeCount = u32(globals.shape.z);
  let fragCoord = in.uv * globals.canvas.xy;
  if (globals.optics.x > 0.5) {
    return nativeGlass(in.uv, fragCoord, shapeCount);
  }
  let background = sampleBackgroundSharp(in.uv);
  let containerOpacity = clamp(globals.container.x, 0.0, 1.0);

  let sdfSample = sceneSdfSample(fragCoord, shapeCount, globals.shape.x);
  let distance = sdfSample.distance;
  let fillMask = 1.0 - smoothstep(0.0, 1.4, distance);
  let gradient = sdfSample.gradient;
  let pixelWidth = max(fwidth(distance), 0.75);
  let specularDistanceUnitsPerPx = max(
    length(vec2f(dpdx(distance), dpdy(distance))),
    SPECULAR_DISTANCE_SCALE_FLOOR,
  );
  let specularDistancePx = distance / specularDistanceUnitsPerPx;
  let specularInwardDistancePx = max(-specularDistancePx, 0.0);
  let rimWidthPx = max(globals.specular.y, 0.0001);
  let specularOuterMask = 1.0 - smoothstep(0.0, SPECULAR_EDGE_FEATHER_PX, specularDistancePx);
  let specularInnerMask = 1.0 - smoothstep(
    rimWidthPx,
    rimWidthPx + SPECULAR_EDGE_FEATHER_PX,
    specularInwardDistancePx,
  );
  let rimBandMask = specularOuterMask * specularInnerMask;
  let rimNormal = gradient;
  let lightDir = normalize(
    select(vec2f(1.0, 0.0), globals.lighting.xy, dot(globals.lighting.xy, globals.lighting.xy) > 0.0001),
  );
  let mirroredLightDir = -lightDir;

  let bezelWidth = max(globals.shape.y, pixelWidth * 2.0);
  let inwardDistance = max(-distance, 0.0);
  let bezelProgress = clamp(inwardDistance / bezelWidth, 0.0, 1.0);
  let profileResult = evaluateHeightProfile(globals.shape.w, bezelProgress);
  let profileHeight = profileResult.x * bezelWidth;
  let flatHeight = evaluateHeightProfile(globals.shape.w, 1.0).x * bezelWidth;
  let surfaceHeight = globals.glass.x + select(profileHeight, flatHeight, inwardDistance > bezelWidth);
  let surfaceSlope = sampleSurfaceSlope(in.uv);

  // The displacement prepass filters the 2D bevel slope before we rebuild the
  // 3D surface normal. Keeping this as a surface field, rather than a final
  // pixel displacement, lets the glass and content refraction paths still use
  // their own IOR, depth, and dispersion settings.
  let surfaceNormal = normalize(vec3f(surfaceSlope, 1.0));
  let dispersion = max(globals.glass.w, 0.0);
  let baseIor = max(globals.glass.z, 1.0001);
  let refractedRayRed = refract(
    vec3f(0.0, 0.0, -1.0),
    surfaceNormal,
    1.0 / max(baseIor + dispersion, 1.0001),
  );
  let refractedRayGreen = refract(vec3f(0.0, 0.0, -1.0), surfaceNormal, 1.0 / baseIor);
  let refractedRayBlue = refract(
    vec3f(0.0, 0.0, -1.0),
    surfaceNormal,
    1.0 / max(baseIor - dispersion, 1.0001),
  );
  let displacementPxRed = select(
    refractedRayRed.xy / max(-refractedRayRed.z, 0.0001) * surfaceHeight * globals.glass.y,
    vec2f(0.0),
    fillMask <= 0.0,
  );
  let displacementPxGreen = select(
    refractedRayGreen.xy / max(-refractedRayGreen.z, 0.0001) * surfaceHeight * globals.glass.y,
    vec2f(0.0),
    fillMask <= 0.0,
  );
  let displacementPxBlue = select(
    refractedRayBlue.xy / max(-refractedRayBlue.z, 0.0001) * surfaceHeight * globals.glass.y,
    vec2f(0.0),
    fillMask <= 0.0,
  );
  if (globals.debug.x > 0.5) {
    // Signed pixel displacement is centered at 0.5 for display in the color target:
    // red/green hold x/y displacement, blue stays zero.
    let debugDisplacement = displacementPxGreen * DEBUG_DISPLACEMENT_ENCODE_SCALE + vec2f(0.5);
    let debugColor = mix(background, vec3f(debugDisplacement, 0.0), fillMask);
    return vec4f(mix(background, debugColor, containerOpacity), 1.0);
  }
  let contentBaseIor = max(globals.content.x, 1.0001);
  let contentRefractedRayRed = refract(
    vec3f(0.0, 0.0, -1.0),
    surfaceNormal,
    1.0 / max(contentBaseIor + dispersion, 1.0001),
  );
  let contentRefractedRayGreen = refract(vec3f(0.0, 0.0, -1.0), surfaceNormal, 1.0 / contentBaseIor);
  let contentRefractedRayBlue = refract(
    vec3f(0.0, 0.0, -1.0),
    surfaceNormal,
    1.0 / max(contentBaseIor - dispersion, 1.0001),
  );
  let contentDisplacementPxRed = select(
    contentRefractedRayRed.xy /
      max(-contentRefractedRayRed.z, 0.0001) *
      globals.content.y *
      globals.glass.y,
    vec2f(0.0),
    fillMask <= 0.0,
  );
  let contentDisplacementPxGreen = select(
    contentRefractedRayGreen.xy /
      max(-contentRefractedRayGreen.z, 0.0001) *
      globals.content.y *
      globals.glass.y,
    vec2f(0.0),
    fillMask <= 0.0,
  );
  let contentDisplacementPxBlue = select(
    contentRefractedRayBlue.xy /
      max(-contentRefractedRayBlue.z, 0.0001) *
      globals.content.y *
      globals.glass.y,
    vec2f(0.0),
    fillMask <= 0.0,
  );
  let refractedUvRed = in.uv + displacementPxRed / globals.canvas.xy;
  let refractedUvGreen = in.uv + displacementPxGreen / globals.canvas.xy;
  let refractedUvBlue = in.uv + displacementPxBlue / globals.canvas.xy;
  let refractedColor = faceColor(vec3f(
    sampleBackgroundBlurred(refractedUvRed).r,
    sampleBackgroundBlurred(refractedUvGreen).g,
    sampleBackgroundBlurred(refractedUvBlue).b,
  ));
  let reflectedUv = in.uv + rimNormal * globals.specularSecondary.z / globals.canvas.xy;
  let reflectedColor = sampleBackgroundBlurred(reflectedUv);
  let glass = mix(refractedColor, globals.tint.rgb, globals.tint.a);
  let refractedLuma = dot(refractedColor, vec3f(0.2126, 0.7152, 0.0722));
  let reflectedLuma = dot(reflectedColor, vec3f(0.2126, 0.7152, 0.0722));

  // Reflection only shows when the reflected sample is bright enough and the refracted sample
  // underneath is dark enough to accept it.
  let reflectionPresence = smoothstep(0.2, 0.85, reflectedLuma);
  let refractionAcceptance = 1.0 - smoothstep(0.35, 0.85, refractedLuma);
  let reflectionBlend = reflectionPresence * refractionAcceptance;
  let edgeSpecularColor = mix(refractedColor, reflectedColor, reflectionBlend);

  let glassInterior = applyGlassContent(
    glass,
    fragCoord,
    shapeCount,
    pixelWidth,
    contentDisplacementPxRed,
    contentDisplacementPxGreen,
    contentDisplacementPxBlue,
  );

  // White specular is a separate rim-only highlight driven by 2D normal/light alignment and
  // then masked back to the configured rim band. The mask uses derivative-scaled
  // screen-pixel distance so smooth SDF blends do not stretch hairline highlights.
  let primaryBandProgress = clamp(
    specularInwardDistancePx / max(rimWidthPx, SPECULAR_EDGE_FEATHER_PX),
    0.0,
    1.0,
  );
  let oppositeBandProgress = primaryBandProgress;
  let primaryStrength = globals.specular.x - globals.specularSecondary.y * primaryBandProgress * primaryBandProgress;
  let oppositeStrength =
    globals.specularSecondary.x - globals.specularSecondary.y * oppositeBandProgress * oppositeBandProgress;
  let oppositeRimBandMask = rimBandMask;
  let rimSpecular = pow(max(dot(rimNormal, lightDir), 0.0), globals.specular.z);
  let mirroredRimSpecular = pow(max(dot(rimNormal, mirroredLightDir), 0.0), globals.specular.z);
  let primarySpecularOpacity = clamp(rimSpecular * primaryStrength, 0.0, 1.0);
  let oppositeSpecularOpacity = clamp(mirroredRimSpecular * oppositeStrength, 0.0, 1.0);
  let combinedRimSpecularOpacity = clamp(
    primarySpecularOpacity * rimBandMask + oppositeSpecularOpacity * oppositeRimBandMask,
    0.0,
    1.0,
  );
  let whiteSpecularOpacity = combinedRimSpecularOpacity * globals.specular.w;
  let coloredEdgeOpacity = combinedRimSpecularOpacity;
  let whiteSpecular = vec3f(1.0) * whiteSpecularOpacity;

  var color = background;
  if (fillMask > 0.0) {
    color = mix(color, glassInterior, fillMask);
    color = mix(color, edgeSpecularColor, coloredEdgeOpacity);
    color = color + whiteSpecular;
    color = color + keyLightColor(rimNormal, inwardDistance, bezelWidth) * fillMask;
  }

  return vec4f(mix(background, color, containerOpacity), 1.0);
}
`

// Used by the offscreen metrics pass. This samples the blurred backdrop over the
// interior of a container so the renderer can expose backdrop luminance/color statistics.
export const METRICS_SHADER = /* wgsl */ `
${SHADER_SHARED}

${BackdropMetricsBoundsLayout.wgsl('MetricsBounds')}

@group(0) @binding(0) var<uniform> globals: Globals;
@group(0) @binding(1) var<storage, read> shapes: array<ShapeData>;
@group(0) @binding(2) var<storage, read> submersionCells: array<SubmersionCellData>;
@group(0) @binding(3) var metricsSampler: sampler;
@group(0) @binding(4) var blurredBackdrop: texture_2d<f32>;
@group(0) @binding(5) var<uniform> metricsBounds: MetricsBounds;

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  let shapeCount = u32(globals.shape.z);
  let positionPx = mix(metricsBounds.bounds.xy, metricsBounds.bounds.zw, in.uv);
  let insideCanvas =
    all(positionPx >= vec2f(0.0)) &&
    all(positionPx <= globals.canvas.xy);
  let distance = sceneSdfSample(positionPx, shapeCount, globals.shape.x).distance;
  // This uses bezel width as the interior cutoff. For heavily fused shapes with
  // spacing wider than the bezel, the transition band can extend past this threshold,
  // but we accept that simplification for now because it does not occur in our target use cases.
  let isInterior = insideCanvas && distance <= -globals.shape.y;
  let color = textureSampleLevel(blurredBackdrop, metricsSampler, positionPx / globals.canvas.xy, 0.0).rgb;
  return vec4f(color, select(0.0, 1.0, isInterior));
}
`

// Composites one DOM-backed Html texture into the scene using the node's world transform.
export const HTML_COMPOSITE_SHADER = /* wgsl */ `
${HtmlCompositeParamsLayout.wgsl('HtmlCompositeParams')}

@group(0) @binding(0) var compositeSampler: sampler;
@group(0) @binding(1) var sceneTexture: texture_2d<f32>;
@group(0) @binding(2) var htmlTexture: texture_2d<f32>;
@group(0) @binding(3) var<uniform> params: HtmlCompositeParams;

struct VertexOutput {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
};

@vertex
fn vertexMain(@builtin(vertex_index) vertexIndex: u32) -> VertexOutput {
  var positions = array<vec2f, 3>(
    vec2f(-1.0, -3.0),
    vec2f(-1.0, 1.0),
    vec2f(3.0, 1.0),
  );

  let position = positions[vertexIndex];
  var output: VertexOutput;
  output.position = vec4f(position, 0.0, 1.0);
  output.uv = vec2f(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5);
  return output;
}

@fragment
fn fragmentMain(in: VertexOutput) -> @location(0) vec4f {
  let sceneColor = textureSampleLevel(sceneTexture, compositeSampler, in.uv, 0.0);
  let fragCoord = in.uv * params.canvas.xy;
  let localPos = vec2f(
    params.inverse0.x * fragCoord.x + params.inverse0.y * fragCoord.y + params.inverse0.z,
    params.inverse1.x * fragCoord.x + params.inverse1.y * fragCoord.y + params.inverse1.z,
  );
  let copiedSize = vec2f(params.inverse0.w, params.inverse1.w);

  if (
    any(params.canvas.zw <= vec2f(0.0)) ||
    any(copiedSize <= vec2f(0.0)) ||
    any(localPos < vec2f(0.0)) ||
    any(localPos > copiedSize)
  ) {
    return sceneColor;
  }

  let htmlColor = textureSampleLevel(htmlTexture, compositeSampler, localPos * params.canvas.zw, 0.0);
  let htmlAlpha = htmlColor.a * clamp(params.opacity.x, 0.0, 1.0);
  return vec4f(mix(sceneColor.rgb, htmlColor.rgb, htmlAlpha), 1.0);
}
`
