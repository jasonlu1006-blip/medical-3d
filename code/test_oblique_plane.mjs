import assert from 'node:assert/strict';
import test from 'node:test';
import { DISPLAY_SIZE, SLICE_STEP, createObliqueSlice, makeObliquePlane } from '../web/oblique-plane.js';

test('an oblique slice keeps a centered sphere round and the same size at every angle', () => {
 const frames = 63;
 const side = 96;
 const rasterSide = 256;
 const sphereRadius = 80;
 const stack = new Uint8Array(side * side * frames);
 for (let frame = 0; frame < frames; frame++) {
  const y = ((frames - 1) / 2 - frame) * SLICE_STEP;
  for (let row = 0; row < side; row++) {
   const z = ((row + .5) / side - .5) * DISPLAY_SIZE;
   for (let column = 0; column < side; column++) {
    const x = ((column + .5) / side - .5) * DISPLAY_SIZE;
    if (Math.hypot(x, y, z) <= sphereRadius) stack[(frame * side + row) * side + column] = 255;
   }
  }
 }

 let raster;
 const canvas = {
  width: rasterSide,
  height: rasterSide,
  getContext: () => ({
   createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
   putImageData: image => { raster = image.data; },
  }),
 };
 const slice = createObliqueSlice(canvas, frames);
 const center = { x: 383.5, y: 383.5, frame: 31 };
 const angles = [[0, 0], [45, 0], [45, 45], [90, 0], [0, 90], [-135, -70]];
 const diameters = [];
 for (const [yaw, pitch] of angles) {
  const plane = makeObliquePlane(yaw, pitch, center, frames);
  slice.draw(stack, plane, center, side);

  let horizontal = 0;
  let vertical = 0;
  for (let i = 0; i < rasterSide; i++) {
   if (raster[(rasterSide / 2 * rasterSide + i) * 4] >= 128) horizontal++;
   if (raster[(i * rasterSide + rasterSide / 2) * 4] >= 128) vertical++;
  }
  assert.ok(horizontal > 0 && vertical > 0, `empty center at yaw ${yaw}, pitch ${pitch}`);
  diameters.push(horizontal, vertical);
 }
 assert.ok(Math.max(...diameters) - Math.min(...diameters) <= 2, `sphere diameters in pixels: ${diameters.join(', ')}`);
});
