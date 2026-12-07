import { MathUtils, Vector3 } from './vendor/three-0.180.0/three.module.min.js';

export const DISPLAY_SIZE = 256;
export const IMAGE_SIZE = 768;
export const SLICE_STEP = 4;

const HALF = DISPLAY_SIZE / 2;
const SOURCE_SCALE = IMAGE_SIZE / DISPLAY_SIZE;
const SOURCE_LAST = IMAGE_SIZE - 1;
const EDGE_TOLERANCE = 1e-7;
const AXES = ['x', 'y', 'z'];
const WORLD_UP = new Vector3(0, 1, 0);
const INSET_EYE = new Vector3(1, .84, 1.22).normalize();
const INSET_RIGHT = new Vector3().crossVectors(WORLD_UP, INSET_EYE).normalize();
const INSET_UP = new Vector3().crossVectors(INSET_EYE, INSET_RIGHT);
const BOX_EDGE_DIRECTIONS = [1, 2, 4];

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

function sectionVertices(corners, edges, normal, offset) {
 const distances = corners.map(corner => corner.dot(normal) - offset);
 const points = [];
 const add = point => {
  if (!points.some(existing => existing.distanceToSquared(point) <= EDGE_TOLERANCE ** 2)) points.push(point);
 };
 for (const {from, to} of edges) {
  const a = distances[from];
  const b = distances[to];
  if (Math.abs(a) <= EDGE_TOLERANCE) add(corners[from]);
  if (Math.abs(b) <= EDGE_TOLERANCE) add(corners[to]);
  if ((a < -EDGE_TOLERANCE && b > EDGE_TOLERANCE) || (a > EDGE_TOLERANCE && b < -EDGE_TOLERANCE)) {
   add(corners[from].clone().lerp(corners[to], a / (a - b)));
  }
 }
 if (points.length <= 2) return points;

 const center = points.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(points.length);
 const tangent = points[0].clone().sub(center).normalize();
 const bitangent = new Vector3().crossVectors(normal, tangent).normalize();
 const angle = point => Math.atan2(point.dot(bitangent) - center.dot(bitangent), point.dot(tangent) - center.dot(tangent));
 return points.sort((a, b) => angle(a) - angle(b));
}

export function drawCutOrientation(canvas, normal, offset, n) {
 const ctx = canvas.getContext('2d');
 if (!ctx) return;
 const {width, height} = canvas;
 ctx.clearRect(0, 0, width, height);
 if (width === 0 || height === 0 || n < 2) return;

 const halfStack = halfHeight(n);
 const corners = Array.from({length: 8}, (_, i) => new Vector3(
  i & 1 ? HALF : -HALF,
  i & 2 ? halfStack : -halfStack,
  i & 4 ? HALF : -HALF,
 ));
 const edges = [];
 for (let from = 0; from < corners.length; from++) {
  for (const bit of BOX_EDGE_DIRECTIONS) {
   if (!(from & bit)) edges.push({from, to: from | bit, front: from !== 0});
  }
 }
 const scale = .38 * Math.min(
  width / support(INSET_RIGHT, halfStack),
  height / support(INSET_UP, halfStack),
 );
 const project = point => [
  width / 2 + scale * point.dot(INSET_RIGHT),
  height / 2 - scale * point.dot(INSET_UP),
 ];
 const vertices = corners.map(project);
 function outline(front) {
  ctx.beginPath();
  for (const edge of edges) {
   if (edge.front !== front) continue;
   ctx.moveTo(...vertices[edge.from]);
   ctx.lineTo(...vertices[edge.to]);
  }
  ctx.strokeStyle = front ? '#8da9bca6' : '#8da9bc45';
  ctx.stroke();
 }

 ctx.save();
 ctx.lineWidth = Math.min(width, height) / 72;
 ctx.lineJoin = 'round';
 ctx.lineCap = 'round';
 outline(false);
 const section = sectionVertices(corners, edges, normal, offset).map(project);
 if (section.length) {
  ctx.beginPath();
  if (section.length === 1) {
   ctx.arc(...section[0], ctx.lineWidth * 1.2, 0, Math.PI * 2);
  } else {
   ctx.moveTo(...section[0]);
   for (const point of section.slice(1)) ctx.lineTo(...point);
   if (section.length > 2) ctx.closePath();
  }
  ctx.fillStyle = '#75dacc6b';
  if (section.length !== 2) ctx.fill();
  ctx.lineWidth *= 1.35;
  ctx.strokeStyle = '#9ff5e5';
  ctx.stroke();
  ctx.lineWidth /= 1.35;
 }
 outline(true);
 ctx.restore();
}
