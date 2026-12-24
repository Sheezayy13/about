/**
 * Shared 3D kit: renderer, lights, soft shadows, and the sculpting and
 * fur tools the animals are made with. No model files: everything is code.
 */
import * as THREE from 'three';

export const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  return renderer;
}

/** A tiny photo studio. The softboxes are what you see reflected in the eyes. */
export function lightScene(renderer, scene) {
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0x23252f);
  const panel = (power, [w, h], [x, y, z]) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffffff).multiplyScalar(power), side: THREE.DoubleSide }),
    );
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    studio.add(mesh);
  };
  panel(8, [4, 3], [-3, 5, 5]);
  panel(2, [2, 5], [7, 1, 1]);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.02).texture;
  pmrem.dispose();
  const key = new THREE.DirectionalLight(0xfff4ea, 2);
  key.position.set(-3, 6, 7);
  scene.add(key);
}

/** Soft round shadow on the page behind an animal. */
export function shadowDisc() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(5, 6, 20, 1)');
  g.addColorStop(0.5, 'rgba(5, 6, 20, 0.4)');
  g.addColorStop(1, 'rgba(5, 6, 20, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material);
}

/* Sculpting: shapes are distance functions that melt into each other --------- */

export const ellipsoid = (cx, cy, cz, rx, ry, rz) => (x, y, z) => {
  const [a, b, c] = [(x - cx) / rx, (y - cy) / ry, (z - cz) / rz];
  const k0 = Math.hypot(a, b, c);
  const k1 = Math.hypot(a / rx, b / ry, c / rz);
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
};

/** A limb from a to b, with its own thickness at each end. */
export const limb = (a, b, ra, rb = ra) => {
  const d = b.map((n, i) => n - a[i]);
  const dd = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
  return (x, y, z) => {
    const p = [x - a[0], y - a[1], z - a[2]];
    const h = Math.min(1, Math.max(0, (p[0] * d[0] + p[1] * d[1] + p[2] * d[2]) / dd));
    return Math.hypot(p[0] - d[0] * h, p[1] - d[1] * h, p[2] - d[2] * h) - (ra + (rb - ra) * h);
  };
};

/** Melts shapes together; a bigger k is a softer join. */
export const blend = (k, ...shapes) => (x, y, z) => {
  let d = shapes[0](x, y, z);
  for (let i = 1; i < shapes.length; i++) {
    const e = shapes[i](x, y, z);
    const h = Math.max(0, k - Math.abs(d - e)) / k;
    d = Math.min(d, e) - h * h * k * 0.25;
  }
  return d;
};

const slope = (sdf, x, y, z) => {
  const e = 0.004;
  const g = [sdf(x + e, y, z) - sdf(x - e, y, z), sdf(x, y + e, z) - sdf(x, y - e, z), sdf(x, y, z + e) - sdf(x, y, z - e)];
  const l = Math.hypot(...g) || 1;
  return g.map((n) => n / l);
};

/** Turns a distance function into triangles (naive surface nets). `uphill` is its direction, if there's a quick way to know it. */
export function sculpt(sdf, [min, max], step = 0.06, uphill = (x, y, z) => slope(sdf, x, y, z)) {
  const n = min.map((low, i) => Math.ceil((max[i] - low) / step) + 1);
  const at = (i, j, k) => i + n[0] * (j + n[1] * k);
  const field = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) field[at(i, j, k)] = sdf(min[0] + i * step, min[1] + j * step, min[2] + k * step);

  const ids = new Int32Array(field.length).fill(-1);
  const points = [];
  const normals = [];
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        let crossings = 0;
        const sum = [0, 0, 0];
        const edge = (a, b) => {
          const va = field[at(i + a[0], j + a[1], k + a[2])];
          const vb = field[at(i + b[0], j + b[1], k + b[2])];
          if (va < 0 === vb < 0) return;
          const t = va / (va - vb);
          for (let c = 0; c < 3; c++) sum[c] += a[c] + (b[c] - a[c]) * t;
          crossings++;
        };
        for (let u = 0; u < 2; u++)
          for (let v = 0; v < 2; v++) {
            edge([0, u, v], [1, u, v]);
            edge([u, 0, v], [u, 1, v]);
            edge([u, v, 0], [u, v, 1]);
          }
        if (!crossings) continue;
        let p = [i, j, k].map((cell, c) => min[c] + (cell + sum[c] / crossings) * step);
        for (let pass = 0; pass < 2; pass++) {
          const g = uphill(...p);
          const d = sdf(...p);
          p = p.map((value, c) => value - g[c] * d * 0.8);
        }
        ids[at(i, j, k)] = points.length;
        points.push(p);
        normals.push(uphill(...p));
      }

  const index = [];
  const quad = (a, b, c, d) => {
    if (Math.min(a, b, c, d) < 0) return;
    const [A, B, C] = [points[a], points[b], points[c]];
    const u = B.map((v, i) => v - A[i]);
    const w = C.map((v, i) => v - A[i]);
    const facing = (u[1] * w[2] - u[2] * w[1]) * normals[a][0] + (u[2] * w[0] - u[0] * w[2]) * normals[a][1] + (u[0] * w[1] - u[1] * w[0]) * normals[a][2];
    if (facing > 0) index.push(a, b, c, a, c, d);
    else index.push(a, c, b, a, d, c);
  };
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++) {
        const inside = field[at(i, j, k)] < 0;
        if (inside !== field[at(i + 1, j, k)] < 0) quad(ids[at(i, j - 1, k - 1)], ids[at(i, j, k - 1)], ids[at(i, j, k)], ids[at(i, j - 1, k)]);
        if (inside !== field[at(i, j + 1, k)] < 0) quad(ids[at(i - 1, j, k - 1)], ids[at(i, j, k - 1)], ids[at(i, j, k)], ids[at(i - 1, j, k)]);
        if (inside !== field[at(i, j, k + 1)] < 0) quad(ids[at(i - 1, j - 1, k)], ids[at(i, j - 1, k)], ids[at(i, j, k)], ids[at(i - 1, j, k)]);
      }
  return { points, normals, index };
}

/** Front of a sculpted shape at (x, y): where eyes and noses go. */
export function front(sdf, x, y) {
  let z = 1.2;
  for (let i = 0; i < 60; i++) {
    const d = sdf(x, y, z);
    if (d < 0.001) break;
    z -= d * 0.7;
  }
  return z;
}

/* Fur: the same skin drawn many times, each a little further out, with only
   the tips of the hairs left on the outer copies. ---------------------------- */

const SHELLS = { near: 18, far: 10 }; // fewer copies are enough for a tiny animal

export const furLight = { uRim: { value: new THREE.Color(0xffffff) }, uTime: { value: 0 } };

const vertexShader = /* glsl */ `
  attribute float fur;
  attribute float sway;
  attribute vec3 comb;
  attribute vec3 tint;
  uniform float uTime;
  uniform float uShells;
  varying vec3 vRoot;
  varying vec3 vTint;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vShell;
  varying float vFur;

  void main() {
    float shell = float(gl_InstanceID) / (uShells - 1.0);
    vRoot = position;
    vTint = tint;
    vShell = shell;
    vFur = fur;
    vec3 p = position + normalize(normal + comb * (0.35 + shell)) * fur * shell;
    p.x += sin(uTime * 1.6 - sway * 2.2) * sway * sway * 0.16;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = normalize(-view.xyz);
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uRim;
  uniform float uDensity;
  varying vec3 vRoot;
  varying vec3 vTint;
  varying vec3 vNormal;
  varying vec3 vView;
  varying float vShell;
  varying float vFur;

  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  // One layer of hairs: x = how much hair is here, y = which hair it is.
  vec2 hairs(vec3 q) {
    q += sin(q.yzx * 1.7) * 0.45;
    vec3 id = floor(q);
    float which = hash(id);
    float reach = 0.4 + 0.6 * which;
    float radius = 0.8 * sqrt(max(0.0, 1.0 - vShell / reach));
    return vec2(1.0 - smoothstep(radius * 0.45, radius, length(fract(q) - 0.5)), which);
  }

  void main() {
    vec2 a = hairs(vRoot * uDensity);
    vec2 b = hairs(vRoot * uDensity * 1.63 + 7.3);
    vec2 hair = a.x > b.x ? a : b;
    float alpha = vShell == 0.0 ? 1.0 : hair.x * (1.0 - vShell * 0.35);
    if (alpha < 0.12) discard;

    vec3 n = normalize(vNormal);
    float key = clamp(dot(n, normalize(vec3(-0.45, 0.75, 0.6))) * 0.62 + 0.38, 0.0, 1.0);
    float edge = pow(1.0 - clamp(dot(n, normalize(vView)), 0.0, 1.0), 2.2);
    float back = clamp(dot(n, normalize(vec3(0.75, 0.55, -0.5))) * 0.6 + 0.4, 0.0, 1.0);
    float depth = vFur > 0.01 ? mix(0.5, 1.12, pow(vShell, 0.7)) : 1.0;

    vec3 light = vec3(1.0, 0.95, 0.88) * key * 1.05 + mix(vec3(0.13, 0.12, 0.17), vec3(0.26, 0.29, 0.4), n.y * 0.5 + 0.5);
    vec3 color = vTint * (0.86 + 0.26 * hair.y) * light * depth;
    color += uRim * edge * back * (0.12 + 0.5 * vShell);
    gl_FragColor = vec4(color, alpha);
    #include <colorspace_fragment>
  }
`;

/**
 * Grows fur on a sculpted shape.
 *  tint(x, y, z)  → colour (0xrrggbb)       length(x, y, z) → hair length
 *  comb(x, y, z)  → direction hairs lie in  sway(x, y, z)   → 0–1, for tails
 */
export function furry(shape, { tint, length, comb = () => [0, -0.5, 0], sway = () => 0, density = 29 }) {
  const { points, normals, index } = shape;
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.instanceCount = SHELLS.far;
  const colour = new THREE.Color();
  const put = (name, size, values) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, size));
  put('position', 3, points.flat());
  put('normal', 3, normals.flat());
  put('tint', 3, points.flatMap((p) => colour.set(tint(...p)).toArray()));
  put('fur', 1, points.map((p) => length(...p)));
  put('comb', 3, points.flatMap((p) => comb(...p)));
  put('sway', 1, points.map((p) => sway(...p)));
  geometry.setIndex(index);
  const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...furLight, uDensity: { value: density }, uShells: { value: SHELLS.far } }, transparent: true });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.userData.fur = true;
  return mesh;
}

/** Thicker fur for close-ups, thinner (and faster) when tiny. */
export function setFurDetail(mesh, close) {
  mesh.geometry.instanceCount = mesh.material.uniforms.uShells.value = close ? SHELLS.near : SHELLS.far;
}
