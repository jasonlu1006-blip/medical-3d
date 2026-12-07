import { MathUtils, Vector3 } from './vendor/three-0.180.0/three.module.min.js';

export const DISPLAY_SIZE = 256;
export const IMAGE_SIZE = 768;
export const SLICE_STEP = 4;

const HALF = DISPLAY_SIZE / 2;
const SOURCE_SCALE = IMAGE_SIZE / DISPLAY_SIZE;
const SOURCE_LAST = IMAGE_SIZE - 1;
const EDGE_TOLERANCE = 1e-7;
const AXES = ['x', 'y', 'z'];

function halfHeight(n) {
 return (n - 1) * SLICE_STEP / 2;
}

function pointWorld(point, n) {
 return new Vector3(
  (point.x + .5) / SOURCE_SCALE - HALF,
  halfHeight(n) - SLICE_STEP * point.frame,
  (point.y + .5) / SOURCE_SCALE - HALF,
 );
}

function nearestPoint(x, y, z, n) {
 return {
  x: MathUtils.clamp(Math.round((x + HALF) * SOURCE_SCALE - .5), 0, SOURCE_LAST),
  y: MathUtils.clamp(Math.round((z + HALF) * SOURCE_SCALE - .5), 0, SOURCE_LAST),
  frame: MathUtils.clamp(Math.round((halfHeight(n) - y) / SLICE_STEP), 0, n - 1),
 };
}

function support(direction, height, halfWidth = HALF) {
 return (Math.abs(direction.x) + Math.abs(direction.z)) * halfWidth + Math.abs(direction.y) * height;
}

export function makeObliquePlane(yawDegrees, pitchDegrees, point, n) {
 const yaw = MathUtils.degToRad(yawDegrees);
 const pitch = MathUtils.degToRad(pitchDegrees);
 const sinYaw = Math.sin(yaw);
 const cosYaw = Math.cos(yaw);
 const cosPitch = Math.cos(pitch);
 // Yaw turns from +Z toward +X. Pitch raises the normal toward +Y.
 const normal = new Vector3(sinYaw * cosPitch, Math.sin(pitch), cosYaw * cosPitch);
 const right = new Vector3(cosYaw, 0, -sinYaw);
 const up = new Vector3().crossVectors(normal, right);
 const height = halfHeight(n);
 return {
  normal, right, up,
  offset: normal.dot(pointWorld(point, n)),
  limit: support(normal, height),
  // Fit the projected box at every depth while keeping both image axes at the same scale.
  radius: Math.max(support(right, height), support(up, height)),
 };
}

function inBounds(x, y, z, height) {
 return Math.abs(x) <= HALF + EDGE_TOLERANCE &&
  Math.abs(y) <= height + EDGE_TOLERANCE && Math.abs(z) <= HALF + EDGE_TOLERANCE;
}

export function pointInOblique(plane, u, v, n) {
 if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) return null;
 const across = (2 * u - 1) * plane.radius;
 const above = (1 - 2 * v) * plane.radius;
 const hit = plane.normal.clone().multiplyScalar(plane.offset)
  .addScaledVector(plane.right, across).addScaledVector(plane.up, above);
 return inBounds(hit.x, hit.y, hit.z, halfHeight(n)) ? nearestPoint(hit.x, hit.y, hit.z, n) : null;
}

export function moveObliquePoint(plane, point, nextOffset, n) {
 const position = pointWorld(point, n);
 if (!Number.isFinite(nextOffset)) return nearestPoint(position.x, position.y, position.z, n);
 const edge = HALF - .5 / SOURCE_SCALE;
 const bounds = { x: edge, y: halfHeight(n), z: edge };
 const limit = support(plane.normal, bounds.y, edge);
 // The render plane can reach the box edge. Its nearest source-pixel center sits half a pixel in.
 const requested = MathUtils.clamp(nextOffset, -limit, limit);
 let free = AXES;
 while (free.length) {
  const remaining = requested - position.dot(plane.normal);
  if (Math.abs(remaining) <= EDGE_TOLERANCE) break;
  const normalWeight = free.reduce((sum, axis) => sum + plane.normal[axis] ** 2, 0);
  if (normalWeight === 0) break;
  const distance = remaining / normalWeight;
  const blocked = [];
  for (const axis of free) {
   const candidate = position[axis] + plane.normal[axis] * distance;
   const clipped = MathUtils.clamp(candidate, -bounds[axis], bounds[axis]);
   if (clipped !== candidate) {
    position[axis] = clipped;
    blocked.push(axis);
   }
  }
  // On a bounded axis, keep the nearest edge and solve again with the remaining axes.
  if (!blocked.length) {
   for (const axis of free) position[axis] += plane.normal[axis] * distance;
   break;
  }
  free = free.filter(axis => !blocked.includes(axis));
 }
 return nearestPoint(position.x, position.y, position.z, n);
}

function sampleVolume(stack, column, row, frame, side, frameStride, frames) {
 column = MathUtils.clamp(column, 0, side - 1);
 row = MathUtils.clamp(row, 0, side - 1);
 frame = MathUtils.clamp(frame, 0, frames - 1);
 const c0 = Math.floor(column);
 const r0 = Math.floor(row);
 const f0 = Math.floor(frame);
 const c1 = Math.min(c0 + 1, side - 1);
 const r1 = Math.min(r0 + 1, side - 1);
 const f1 = Math.min(f0 + 1, frames - 1);
 const columnMix = column - c0;
 const rowMix = row - r0;
 const frameMix = frame - f0;
 const near0 = f0 * frameStride + r0 * side;
 const near1 = near0 + (r1 - r0) * side;
 const far0 = f1 * frameStride + r0 * side;
 const far1 = far0 + (r1 - r0) * side;
 const near = MathUtils.lerp(
  MathUtils.lerp(stack[near0 + c0], stack[near0 + c1], columnMix),
  MathUtils.lerp(stack[near1 + c0], stack[near1 + c1], columnMix),
  rowMix,
 );
 const far = MathUtils.lerp(
  MathUtils.lerp(stack[far0 + c0], stack[far0 + c1], columnMix),
  MathUtils.lerp(stack[far1 + c0], stack[far1 + c1], columnMix),
  rowMix,
 );
 return MathUtils.lerp(near, far, frameMix);
}

export function createObliqueSlice(canvas, n) {
 const context = canvas.getContext('2d');
 const height = halfHeight(n);
 let buffer;
 let previousStack;
 let previousPlane;

 function draw(stack, plane, point, stackSide = DISPLAY_SIZE) {
  const frameStride = stackSide * stackSide;
  if (!Number.isInteger(stackSide) || stackSide < 2 || stackSide > IMAGE_SIZE || stack?.length !== frameStride * n) {
   throw new RangeError('斜切影像尺寸不符');
  }
  const width = canvas.width;
  const rows = canvas.height;
  if (!buffer || buffer.width !== width || buffer.height !== rows) {
   buffer = context.createImageData(width, rows);
   previousStack = null;
  }
  const {normal, right, up, offset, radius} = plane;
  const key = [normal.x, normal.y, normal.z, right.x, right.y, right.z, up.x, up.y, up.z, offset, radius, stackSide].join(',');
  if (previousStack !== stack || previousPlane !== key) {
   // Keep the same world footprint while using the centers of the supplied pixels.
   const gridScale = stackSide / DISPLAY_SIZE;
   const pixels = buffer.data;
   let i = 0;
   for (let row = 0; row < rows; row++) {
    const above = (1 - 2 * (row + .5) / rows) * radius;
    const rowX = normal.x * offset + up.x * above;
    const rowY = normal.y * offset + up.y * above;
    const rowZ = normal.z * offset + up.z * above;
    for (let column = 0; column < width; column++, i += 4) {
     const across = (2 * (column + .5) / width - 1) * radius;
     const x = rowX + right.x * across;
     const y = rowY + right.y * across;
     const z = rowZ + right.z * across;
     const inside = inBounds(x, y, z, height);
     const intensity = inside ? sampleVolume(
      stack, (x + HALF) * gridScale - .5, (z + HALF) * gridScale - .5,
      (height - y) / SLICE_STEP, stackSide, frameStride, n,
     ) : 0;
     pixels[i] = pixels[i + 1] = pixels[i + 2] = intensity;
     pixels[i + 3] = inside ? 255 : 0;
    }
   }
   previousStack = stack;
   previousPlane = key;
  }
  // Repaint the cached pixels before the caller draws its shared crosshair.
  context.putImageData(buffer, 0, 0);
  if (!point) return null;
  const position = pointWorld(point, n);
  return {
   u: .5 + position.dot(right) / (2 * radius),
   v: .5 - position.dot(up) / (2 * radius),
  };
 }
 return {draw};
}
