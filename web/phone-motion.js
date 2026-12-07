import { Euler, MathUtils, Quaternion, Spherical, Vector3 } from './vendor/three-0.180.0/three.module.min.js';

const Z_AXIS = new Vector3(0, 0, 1);
const Y_AXIS = new Vector3(0, 1, 0);
const DEAD_ZONE = MathUtils.degToRad(1.4);
const POLE_MARGIN = MathUtils.degToRad(8);
const SAMPLE_TIMEOUT_MS = 2500;

function tiltOffset(angle, limit) {
 const magnitude = Math.max(0, Math.abs(angle) - DEAD_ZONE);
 return Math.sign(angle) * Math.min(limit, magnitude * 0.85);
}

export function createPhoneMotion({ camera, controls, onState }) {
 const angles = new Euler(0, 0, 0, 'ZXY');
 const screenCorrection = new Quaternion();
 const orientation = new Quaternion();
 const neutralInverse = new Quaternion();
 const relative = new Quaternion();
 const upToY = new Quaternion();
 const yToUp = new Quaternion();
 const offset = new Vector3();
 const orbit = new Spherical();
 const screenOrientation = window.screen?.orientation;
 let state = 'off';
 let attempt = 0;
 let attached = false;
 let disposed = false;
 let hasSample = false;
 let suspended = false;
 let screenAngle;
 let hasHeading;
 let waitTimer;
 let lastUpdate;
 let appliedYaw = 0;
 let appliedPitch = 0;

 function setState(next) {
  if (state === next) return;
  state = next;
  onState?.(next);
 }

 function calibrate() {
  // The view itself stays put. Its current orbit becomes the new reference.
  if (hasSample) neutralInverse.copy(orientation).invert();
  appliedYaw = 0;
  appliedPitch = 0;
  lastUpdate = undefined;
 }

 function forgetSample() {
  hasSample = false;
  calibrate();
 }

 function onOrientation(event) {
  if (document.hidden || !Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
  const angle = screenOrientation?.angle ?? window.orientation ?? 0;
  const heading = Number.isFinite(event.alpha);
  const rebase = !hasSample || angle !== screenAngle || heading !== hasHeading;
  screenAngle = angle;
  hasHeading = heading;
  // Intrinsic rotation about device z, new x, then new y, followed by screen rotation.
  angles.set(MathUtils.degToRad(event.beta), MathUtils.degToRad(event.gamma), MathUtils.degToRad(heading ? event.alpha : 0));
  screenCorrection.setFromAxisAngle(Z_AXIS, -MathUtils.degToRad(angle));
  orientation.setFromEuler(angles).multiply(screenCorrection);
  hasSample = true;
  if (rebase) calibrate();
  if (state === 'waiting') {
   window.clearTimeout(waitTimer);
   setState('active');
  }
 }

 function armTimeout() {
  window.clearTimeout(waitTimer);
  if (!document.hidden && state === 'waiting') {
   waitTimer = window.setTimeout(() => {
    detach();
    setState('unavailable');
   }, SAMPLE_TIMEOUT_MS);
  }
 }

 function onVisibility() {
  forgetSample();
  armTimeout();
 }

 function detach() {
  window.clearTimeout(waitTimer);
  if (attached) {
   window.removeEventListener('deviceorientation', onOrientation);
   window.removeEventListener('orientationchange', forgetSample);
   window.removeEventListener('pagehide', stop);
   screenOrientation?.removeEventListener?.('change', forgetSample);
   document.removeEventListener('visibilitychange', onVisibility);
   attached = false;
  }
  suspended = false;
  forgetSample();
 }

 async function start() {
  if (disposed || state === 'waiting' || state === 'active') return false;
  const OrientationEvent = window.DeviceOrientationEvent;
  if (!window.isSecureContext || typeof OrientationEvent !== 'function') {
   setState('unavailable');
   return false;
  }
  const request = ++attempt;
  setState('waiting');
  if (request !== attempt) return false;
  if (typeof OrientationEvent.requestPermission === 'function') {
   let permission;
   try {
    // Keep this call before the first await so Safari recognizes the button gesture.
    permission = await OrientationEvent.requestPermission();
   } catch (error) {
    if (request === attempt) setState(error?.name === 'SecurityError' ? 'unavailable' : 'denied');
    return false;
   }
   if (request !== attempt) return false;
   if (permission !== 'granted') {
    setState('denied');
    return false;
   }
  }
  window.addEventListener('deviceorientation', onOrientation);
  window.addEventListener('orientationchange', forgetSample);
  window.addEventListener('pagehide', stop);
  screenOrientation?.addEventListener?.('change', forgetSample);
  document.addEventListener('visibilitychange', onVisibility);
  attached = true;
  armTimeout();
  return true;
 }

 function stop() {
  ++attempt;
  detach();
  setState('off');
 }

 function update(time = window.performance.now()) {
  if (state !== 'active' || !hasSample || suspended || document.hidden) return false;
  const elapsed = lastUpdate === undefined ? 16 : MathUtils.clamp(time - lastUpdate, 0, 80);
  lastUpdate = time;
  relative.copy(neutralInverse).multiply(orientation);
  // Use the shortest quaternion rotation so headings that wrap at 360° stay continuous.
  const vectorLength = Math.hypot(relative.x, relative.y, relative.z);
  const rotation = 2 * Math.atan2(vectorLength, Math.abs(relative.w));
  const scale = vectorLength > 1e-8 ? Math.sign(relative.w || 1) * rotation / vectorLength : 0;
  const targetYaw = tiltOffset((-relative.y + 0.45 * relative.z) * scale, 0.85);
  const targetPitch = tiltOffset(-relative.x * scale, 0.55);
  const ease = 1 - Math.exp(-elapsed / 100);
  const yaw = (targetYaw - appliedYaw) * ease;
  const pitch = (targetPitch - appliedPitch) * ease;
  if (Math.abs(yaw) < 0.00005 && Math.abs(pitch) < 0.00005) return false;
  appliedYaw += yaw;
  appliedPitch += pitch;

  // Add only the change in tilt to the live orbit, retaining touch zoom and target.
  upToY.setFromUnitVectors(offset.copy(camera.up).normalize(), Y_AXIS);
  yToUp.copy(upToY).invert();
  offset.subVectors(camera.position, controls.target).applyQuaternion(upToY);
  orbit.setFromVector3(offset);
  if (orbit.radius === 0) return false;
  const minPolar = Math.min(orbit.phi, Math.max(POLE_MARGIN, controls.minPolarAngle));
  const maxPolar = Math.max(orbit.phi, Math.min(Math.PI - POLE_MARGIN, controls.maxPolarAngle));
  orbit.theta += yaw;
  orbit.phi = MathUtils.clamp(orbit.phi + pitch, minPolar, maxPolar);
  camera.position.copy(offset.setFromSpherical(orbit).applyQuaternion(yToUp)).add(controls.target);
  return true;
 }

 return {
  start,
  stop,
  calibrate,
  update,
  suspendGesture() { suspended = true; },
  resumeGesture() { suspended = false; calibrate(); },
  dispose() { disposed = true; stop(); },
 };
}
