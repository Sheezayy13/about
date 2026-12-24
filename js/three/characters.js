/**
 * The three animals: a panda (calm), a bunny (dreamy) and a ginger cat (bold).
 * Each is sculpted from soft shapes, then covered in fur. Colours are natural
 * coat colours; the coloured light on their edges follows the mood.
 */
import * as THREE from 'three';
import { blend, ellipsoid, front, furry, limb, sculpt } from './kit.js';

const { clamp, smoothstep } = THREE.MathUtils;
export const FLOOR = 0.96; // how far below the centre an animal's feet are

const both = (build) => [-1, 1].map(build);
const mixed = new THREE.Color();
const mix = (a, b, t) => mixed.set(a).lerp(new THREE.Color(b), clamp(t, 0, 1)).getHex();
/** 1 inside an ellipse, fading to 0 at its edge. */
const spot = (x, y, cx, cy, rx, ry, soft = 0.25) => 1 - smoothstep(Math.hypot((x - cx) / rx, (y - cy) / ry), 1 - soft, 1 + soft);

const pivot = (position, ...children) => {
  const group = new THREE.Group();
  group.position.set(...position);
  group.add(...children);
  return group;
};

const smooth = (color, roughness = 0.35) => new THREE.MeshPhysicalMaterial({ color, roughness, clearcoat: 1, clearcoatRoughness: 0.15 });
const blob = (r, material, position, scale = [1, 1, 1]) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 18), material);
  m.position.set(...position);
  m.scale.set(...scale);
  return m;
};

/** A wet, glossy eye with a painted iris. */
function eyeball(r, { iris, inner, pupil }) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  g.addColorStop(0, inner);
  g.addColorStop(0.8, iris);
  g.addColorStop(0.97, '#0a0706');
  ctx.fillStyle = '#0a0706';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#050304';
  ctx.beginPath();
  ctx.ellipse(64, 64, 62 * pupil[0], 62 * pupil[1], 0, 0, 7);
  ctx.fill();
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;

  // The texture is projected straight on from the front.
  const geometry = new THREE.SphereGeometry(r, 28, 20);
  const p = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + (p.getX(i) / r) * 0.5, 0.5 + (p.getY(i) / r) * 0.5);
  const ball = new THREE.Mesh(geometry, new THREE.MeshPhysicalMaterial({ map, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.35 }));
  const light = new THREE.MeshBasicMaterial({ color: 0xffffff });
  return pivot([0, 0, 0], ball, blob(r * 0.24, light, [-r * 0.32, r * 0.38, r * 0.82], [1, 1, 0.4]), blob(r * 0.11, light, [r * 0.34, -r * 0.3, r * 0.86], [1, 1, 0.4]));
}

function whiskers(sdf, { y, x, length, color }) {
  const points = [];
  for (const side of [-1, 1])
    for (const n of [-1, 0, 1]) {
      const from = [side * x, y + n * 0.025, front(sdf, side * x, y + n * 0.025)];
      const mid = [side * (x + length * 0.5), y + n * 0.05 + 0.015, from[2] + 0.03];
      const to = [side * (x + length), y + n * 0.09 - 0.02, from[2] - 0.05];
      points.push(...from, ...mid, ...mid, ...to);
    }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false }));
}

/** Little "w" mouth under the nose. */
function mouth(sdf, y, size, color) {
  const material = smooth(color, 0.6);
  const group = new THREE.Group();
  for (const side of [-1, 1]) {
    const curve = [0, 0.35, 0.7, 1].map((k) => {
      const x = side * k * size;
      const py = y - Math.sin(k * Math.PI * 0.75) * size * 0.45;
      return new THREE.Vector3(x, py, front(sdf, x, py) + 0.028);
    });
    group.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(curve), 12, 0.009, 6), material));
  }
  return group;
}

const HEAD_BOX = [[-0.85, -0.7, -0.7], [0.85, 0.7, 0.75]];

/* Coats and shapes ----------------------------------------------------------- */

const ANIMALS = {
  calm: function panda() {
    const white = 0xf4efe6;
    const black = 0x1d1b21;
    const headShape = blend(0.16, ellipsoid(0, 0.02, -0.02, 0.55, 0.46, 0.43), ellipsoid(-0.27, -0.13, 0.08, 0.26, 0.24, 0.26), ellipsoid(0.27, -0.13, 0.08, 0.26, 0.24, 0.26), ellipsoid(0, -0.15, 0.36, 0.185, 0.135, 0.15));
    const patch = (x, y, z) => {
      const side = Math.sign(x) || 1;
      const [dx, dy] = [Math.abs(x) - 0.225, y - 0.015];
      const [u, v] = [dx * 0.82 + dy * 0.57, dy * 0.82 - dx * 0.57];
      return z > 0 && side ? 1 - smoothstep(Math.hypot(u / 0.115, v / 0.165), 0.82, 1.12) : 0;
    };
    const earShape = ellipsoid(0, 0.08, 0, 0.17, 0.165, 0.09);
    const bodyShape = blend(0.14, ellipsoid(0, -0.5, -0.04, 0.47, 0.45, 0.4), ellipsoid(0, -0.24, 0, 0.36, 0.26, 0.3), ...both((s) => limb([s * 0.25, -0.76, 0.1], [s * 0.36, -0.79, 0.44], 0.17, 0.155)));
    const armShape = limb([0, 0, 0], [0, -0.38, 0.2], 0.135, 0.115);
    return {
      headShape,
      headAt: [0, 0.27, 0.06],
      coat: { tint: (x, y, z) => mix(white, black, patch(x, y, z)), length: (x, y, z) => (z > 0.3 && y < 0 ? 0.045 : 0.1) * (1 - patch(x, y, z) * 0.6) },
      ears: { shape: earShape, box: [[-0.25, -0.15, -0.16], [0.25, 0.32, 0.16]], at: (s) => [s * 0.42, 0.34, -0.06], turn: (s) => s * -0.5, tint: () => black, length: 0.085 },
      eyes: { x: 0.2, y: 0.015, r: 0.062, iris: '#3b2416', inner: '#2a1810', pupil: [0.55, 0.55] },
      nose: { y: -0.085, r: 0.062, color: 0x17141a, scale: [1.3, 0.85, 0.7] },
      mouth: { y: -0.16, size: 0.075, color: 0x2a2228 },
      bodyShape,
      bodyBox: [[-0.75, -1.1, -0.6], [0.75, 0.15, 0.8]],
      body: { tint: (x, y, z) => mix(white, black, Math.max(smoothstep(y, -0.36, -0.26), smoothstep(z - Math.abs(y + 0.79) * 0.3, 0.2, 0.32), smoothstep(Math.abs(x), 0.4, 0.48) * (y < -0.6 ? 1 : 0))), length: () => 0.1 },
      arms: { shape: armShape, box: [[-0.25, -0.65, -0.25], [0.25, 0.25, 0.45]], at: (s) => [s * 0.36, -0.24, 0.1], turn: (s) => s * 0.12, tint: () => black, length: 0.085 },
    };
  },

  dreamy: function bunny() {
    const cream = 0xf7efe4;
    const fawn = 0xc99b72;
    const headShape = blend(0.14, ellipsoid(0, 0, 0, 0.4, 0.38, 0.41), ellipsoid(-0.17, -0.13, 0.13, 0.2, 0.18, 0.22), ellipsoid(0.17, -0.13, 0.13, 0.2, 0.18, 0.22), ellipsoid(0, -0.12, 0.33, 0.14, 0.115, 0.13));
    const earShape = ellipsoid(0, 0.36, 0, 0.115, 0.4, 0.06);
    const bodyShape = blend(0.15, ellipsoid(0, -0.55, -0.1, 0.4, 0.4, 0.42), ellipsoid(0, -0.36, 0.08, 0.27, 0.3, 0.26), ...both((s) => ellipsoid(s * 0.27, -0.7, 0.0, 0.2, 0.24, 0.3)), ...both((s) => limb([s * 0.2, -0.87, 0.08], [s * 0.22, -0.88, 0.42], 0.085, 0.08)), ellipsoid(0, -0.72, -0.52, 0.15, 0.15, 0.14));
    const armShape = limb([0, 0, 0], [0, -0.42, 0.1], 0.085, 0.075);
    const inner = (x, y, z) => (z > 0.02 ? spot(x, y, 0, 0.36, 0.075, 0.32, 0.3) : 0);
    return {
      headShape,
      headAt: [0, 0.12, 0.12],
      coat: { tint: (x, y, z) => mix(cream, fawn, Math.max(spot(x, y, 0.28, 0.12, 0.24, 0.26, 0.35), smoothstep(y - z * 0.2, 0.22, 0.36) * 0.8) * 0.85), length: (x, y, z) => (z > 0.33 ? 0.04 : 0.095) },
      ears: { shape: earShape, box: [[-0.2, -0.12, -0.14], [0.2, 0.84, 0.14]], at: (s) => [s * 0.15, 0.27, -0.08], turn: (s) => s * -0.2, tint: (x, y, z) => mix(mix(fawn, cream, 0.25), 0xe9a5a0, inner(x, y, z)), length: (x, y, z) => 0.05 * (1 - inner(x, y, z) * 0.85) },
      eyes: { x: 0.235, y: 0.045, r: 0.085, iris: '#4a2a18', inner: '#2b170d', pupil: [0.66, 0.66] },
      nose: { y: -0.07, r: 0.042, color: 0xdd8f8c, scale: [1.25, 0.8, 0.6] },
      mouth: { y: -0.125, size: 0.055, color: 0x9a6a63 },
      whiskers: { y: -0.12, x: 0.1, length: 0.34, color: 0xffffff },
      bodyShape,
      bodyBox: [[-0.65, -1.1, -0.8], [0.65, 0.05, 0.7]],
      body: { tint: (x, y, z) => mix(cream, fawn, smoothstep(-z + Math.abs(x) * 0.3, 0.05, 0.3) * 0.75), length: (x, y) => (y < -0.8 ? 0.05 : 0.1) },
      arms: { shape: armShape, box: [[-0.18, -0.6, -0.18], [0.18, 0.18, 0.3]], at: (s) => [s * 0.12, -0.42, 0.24], turn: (s) => s * 0.05, tint: () => cream, length: 0.055 },
    };
  },

  bold: function cat() {
    const ginger = 0xe08a3e;
    const rust = 0x7a3410;
    const cream = 0xf9ecdb;
    const headShape = blend(
      0.1,
      ellipsoid(0, 0.02, 0, 0.46, 0.39, 0.4),
      ...both((s) => ellipsoid(s * 0.21, -0.12, 0.12, 0.23, 0.19, 0.22)),
      limb([0, 0.06, 0.32], [0, -0.07, 0.4], 0.075, 0.06),
      ...both((s) => ellipsoid(s * 0.07, -0.145, 0.36, 0.1, 0.08, 0.1)),
      ellipsoid(0, -0.23, 0.29, 0.09, 0.07, 0.09),
    );
    const cone = limb([0, 0, 0], [0, 0.32, 0], 0.2, 0.025);
    const earShape = (x, y, z) => cone(x, y, z * 2.3) * 0.5;
    const inner = (x, y, z) => (z > 0.015 ? clamp(1.35 - Math.abs(x) / Math.max(0.02, (0.13 - y * 0.36)), 0, 1) * smoothstep(y, -0.08, 0.03) : 0);
    const bodyShape = blend(0.12, ellipsoid(0, -0.36, 0.05, 0.28, 0.34, 0.26), ellipsoid(0, -0.66, -0.1, 0.38, 0.3, 0.4), ...both((s) => ellipsoid(s * 0.28, -0.72, 0.08, 0.17, 0.21, 0.25)), ...both((s) => limb([s * 0.31, -0.89, 0.12], [s * 0.31, -0.89, 0.34], 0.075, 0.08)));
    const armShape = blend(0.06, limb([0, 0, 0], [0, -0.46, 0.06], 0.1, 0.075), ellipsoid(0, -0.49, 0.11, 0.09, 0.065, 0.12));
    // The tail hangs over the edge and swishes.
    const path = [[0.28, -0.82, -0.22], [0.58, -0.86, -0.02], [0.72, -1.02, 0.2], [0.7, -1.3, 0.26], [0.76, -1.56, 0.26], [0.88, -1.68, 0.26]];
    const tailShape = blend(0.08, ...path.slice(1).map((p, i) => limb(path[i], p, 0.075 - i * 0.004)));
    const stripes = (n) => smoothstep(Math.sin(n), 0.25, 0.75);
    const face = (x, y, z) => {
      const ax = Math.abs(x);
      const brow = y > 0.13 ? stripes(ax * 27 + 1.5) * smoothstep(y, 0.13, 0.22) * (ax < 0.27 ? 1 : 0) : 0;
      const cheek = ax > 0.27 ? stripes(y * 27 + ax * 6) * smoothstep(ax, 0.27, 0.36) : 0;
      const coat = mix(ginger, rust, Math.max(brow, cheek) * 0.85);
      const bib = Math.max(spot(ax, y, 0.06, -0.19, 0.2, 0.13, 0.3), spot(ax, y, 0.17, 0.0, 0.085, 0.11, 0.4) * 0.45) * (z > 0.1 ? 1 : 0);
      return mix(coat, cream, bib);
    };
    return {
      headShape,
      headAt: [0, 0.22, 0.12],
      coat: { tint: face, length: (x, y, z) => (z > 0.32 ? 0.035 : Math.abs(x) > 0.3 && y < 0 ? 0.12 : 0.075) },
      ears: { shape: earShape, box: [[-0.28, -0.24, -0.18], [0.28, 0.42, 0.18]], at: (s) => [s * 0.28, 0.32, 0.0], turn: (s) => s * -0.3, tint: (x, y, z) => mix(ginger, 0xe2a095, inner(x, y, z)), length: (x, y, z) => 0.05 * (1 - inner(x, y, z) * 0.6) },
      eyes: { x: 0.175, y: 0.025, r: 0.088, iris: '#8fb03a', inner: '#e9e06a', pupil: [0.4, 0.56] },
      nose: { y: -0.085, r: 0.038, color: 0xd98279, scale: [1.3, 0.85, 0.7] },
      mouth: { y: -0.135, size: 0.075, color: 0x7a4234 },
      whiskers: { y: -0.14, x: 0.12, length: 0.42, color: 0xffffff },
      bodyShape,
      bodyBox: [[-0.62, -1.08, -0.65], [0.62, 0.1, 0.6]],
      body: { tint: (x, y, z) => mix(mix(ginger, rust, stripes(y * 26 + Math.abs(x) * 5) * (z < 0.24 ? 0.8 : 0)), cream, Math.max(spot(x, y, 0, -0.38, 0.19, 0.3, 0.3) * (z > 0.1 ? 1 : 0), smoothstep(z, 0.28, 0.36))), length: (x, y, z) => (y < -0.82 ? 0.04 : z > 0.1 && Math.abs(x) < 0.2 ? 0.12 : 0.08) },
      arms: { shape: armShape, box: [[-0.2, -0.62, -0.2], [0.2, 0.18, 0.32]], at: (s) => [s * 0.125, -0.41, 0.18], turn: () => 0, tint: (x, y) => mix(ginger, cream, smoothstep(-y, 0.26, 0.34)), length: 0.05 },
      tail: { shape: tailShape, box: [[0.1, -1.95, -0.45], [1.15, -0.65, 0.5]], tint: (x, y) => mix(mix(ginger, rust, stripes(y * 24 + x * 10) * 0.85), cream, smoothstep(-y, 1.52, 1.62)), length: () => 0.075, sway: (x, y) => clamp((-y - 0.86) / 0.8, 0, 1) },
    };
  },
};

const DETAIL = 0.052;

/** Builds one animal, about 2 units tall, centred on the origin and facing you. */
export function buildCharacter(id) {
  const spec = ANIMALS[id]();
  const { headShape } = spec;
  const constant = (value) => (typeof value === 'function' ? value : () => value);
  const part = ({ shape, box, tint, length, ...rest }) => furry(sculpt(shape, box, DETAIL), { tint, length: constant(length), ...rest });

  // Face fur lies away from the nose and stays short around the eyes.
  const { eyes: eye, nose } = spec;
  const comb = (x, y, z) => [x * 1.1, (y + 0.1) * 1.1 - 0.15, -0.5];
  const clear = (x, y, z) => {
    const nearEye = Math.hypot((Math.abs(x) - eye.x) / 1.1, y - eye.y);
    const nearNose = Math.hypot(x, y - nose.y);
    return z < 0 ? 1 : smoothstep(nearEye, eye.r * 0.85, eye.r * 1.9) * (0.25 + 0.75 * smoothstep(nearNose, nose.r, nose.r * 2.6));
  };
  const headFur = part({ shape: headShape, box: HEAD_BOX, tint: spec.coat.tint, comb, length: (x, y, z) => spec.coat.length(x, y, z) * clear(x, y, z) });

  const eyes = both((side) => {
    const ball = eyeball(eye.r, eye);
    const z = front(headShape, side * eye.x, eye.y);
    ball.position.set(side * eye.x, eye.y, z - eye.r * 0.38);
    ball.rotation.y = side * 0.24;
    const lid = blob(eye.r * 1.13, smooth(0x120c0d, 0.6), [side * eye.x, eye.y, z - eye.r * 0.52], [1.02, 0.98, 1]);
    headFur.add(lid);
    return ball;
  });
  const noseMesh = blob(nose.r, smooth(nose.color, 0.3), [0, nose.y, front(headShape, 0, nose.y) + nose.r * 0.2], nose.scale);

  const ears = both((side) => {
    const { at, turn, ...ear } = spec.ears;
    const group = pivot(at(side), part({ ...ear, comb: () => [0, 0.4, -0.2] }));
    group.rotation.z = group.userData.rest = turn(side);
    group.rotation.y = side * 0.22;
    return group;
  });

  const head = pivot(spec.headAt, headFur, ...eyes, noseMesh, mouth(headShape, spec.mouth.y, spec.mouth.size, spec.mouth.color), ...ears);
  const fine = spec.whiskers && whiskers(headShape, spec.whiskers);
  if (fine) head.add(fine);

  const arms = both((side) => {
    const { at, turn, ...arm } = spec.arms;
    const group = pivot(at(side), part(arm));
    group.rotation.z = group.userData.rest = turn(side);
    return group;
  });

  const body = part({ shape: spec.bodyShape, box: spec.bodyBox, ...spec.body });
  const figure = pivot([0, 0, 0], body, ...arms, head);
  if (spec.tail) figure.add(part(spec.tail));
  // Fur is see-through at the tips, so draw back to front.
  body.renderOrder = 1;
  arms.forEach((arm) => arm.traverse((m) => (m.renderOrder = 2)));
  head.traverse((m) => (m.renderOrder = 3));
  headFur.renderOrder = 4;
  if (fine) fine.renderOrder = 5;
  eyes.forEach((e) => e.traverse((m) => (m.renderOrder = 3)));

  const furs = [];
  figure.traverse((m) => m.userData.fur && furs.push(m));
  return { id, furs, root: pivot([0, 0, 0], figure), figure, head, eyes, ears, arms, nose: noseMesh, whiskers: fine?.material };
}
