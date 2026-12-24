/**
 * Balloon lettering: turns the flat poster text (js/features/lettering.js) into
 * glossy, puffed-up 3D letters that lean, wobble and can be landed on.
 *
 * The real text stays in the page underneath (invisible, still selectable);
 * each 3D letter is drawn exactly where its flat twin is.
 */
import * as THREE from 'three';
import { Spring } from '../lib/spring.js';
import { sculpt } from './kit.js';

const CELLS = 80; // grid cells per em
const STEP = 1 / CELLS;
const FINE = 2; // canvas pixels per cell, when reading the font's outline
const PAD = 18; // cells of space around a letter
const SKIN = 1 / 72; // size of the balloon's triangles, in em
const FLAT = 1.25; // …which can be this much longer front to back
const SWELL = 0.004; // em the outline grows when inflated, so hairlines hold air too
const PUFF = 0.6; // how round the balloons are
const { clamp } = THREE.MathUtils;

/* One glyph ------------------------------------------------------------------ */

const found = { value: 0, x: 0, y: 0 };
const [wx, wy, sx, sy] = [0, 0, 0, 0].map(() => new Float64Array(3));

/** Reads a letter's outline from the font and inflates it like a balloon. */
function buildGlyph(char, font) {
  const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const setFont = () => (context.font = font.replace('SIZE', `${CELLS * FINE}px`));
  setFont();
  const m = context.measureText(char);
  const cells = (px) => Math.ceil(px / FINE) + PAD;
  const x0 = -cells(m.actualBoundingBoxLeft);
  const y0 = -cells(m.actualBoundingBoxDescent);
  const y1 = cells(m.actualBoundingBoxAscent);
  const nx = cells(m.actualBoundingBoxRight) - x0 + 1;
  const ny = y1 - y0 + 1;
  const w = (context.canvas.width = nx * FINE);
  const h = (context.canvas.height = ny * FINE);
  setFont();
  context.fillText(char, -x0 * FINE, y1 * FINE);
  const pixels = context.getImageData(0, 0, w, h).data;
  const ink = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : pixels[(y * w + x) * 4 + 3]);

  // Points along the outline, more precise than a pixel.
  const outline = [];
  for (let y = 0; y < h - 1; y++)
    for (let x = 0; x < w - 1; x++) {
      const a = ink(x, y) - 127.5;
      const right = ink(x + 1, y) - 127.5;
      const down = ink(x, y + 1) - 127.5;
      if (a < 0 !== right < 0) outline.push(x + 0.5 + a / (a - right), y + 0.5);
      if (a < 0 !== down < 0) outline.push(x + 0.5, y + 0.5 + a / (a - down));
    }

  // Distance to the outline at every grid point: positive inside, negative outside.
  // Points next to the outline know their nearest bit of it; the rest ask their neighbours.
  const nearest = new Int32Array(nx * ny).fill(-1);
  const reach2 = new Float32Array(nx * ny).fill(Infinity);
  const offer = (n, i, j, p) => {
    if (p < 0) return;
    const d = (outline[p] - i * FINE) ** 2 + (outline[p + 1] - (ny - 1 - j) * FINE) ** 2;
    if (d < reach2[n]) {
      reach2[n] = d;
      nearest[n] = p;
    }
  };
  for (let p = 0; p < outline.length; p += 2) {
    const i = Math.floor(outline[p] / FINE);
    const j = Math.floor(ny - 1 - outline[p + 1] / FINE);
    for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) offer((j + dj) * nx + i + di, i + di, j + dj, p);
  }
  for (let pass = 0; pass < 4; pass++) {
    const back = pass % 2;
    for (let k = 0; k < nx * ny; k++) {
      const n = back ? nx * ny - 1 - k : k;
      const i = n % nx;
      const j = (n - i) / nx;
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++)
          if (i + di >= 0 && i + di < nx && j + dj >= 0 && j + dj < ny) offer(n, i, j, nearest[n + dj * nx + di]);
    }
  }
  const edge = new Float32Array(nx * ny);
  for (let n = 0; n < edge.length; n++) {
    const X = (n % nx) * FINE;
    const Y = (ny - 1 - Math.floor(n / nx)) * FINE;
    const inside = ink(X, Y) + ink(X - 1, Y) + ink(X, Y - 1) + ink(X - 1, Y - 1) > 510;
    let far = Math.sqrt(reach2[n]);
    if (far < 3) {
      // This close, measure to the outline itself instead of to the nearest point on it.
      const [px, py] = [outline[nearest[n]], outline[nearest[n] + 1]];
      const [cx, cy] = [Math.floor(px), Math.floor(py)];
      let [gx, gy] = [0, 0];
      for (const k of [-1, 0, 1]) {
        gx += (k ? 1 : 2) * (ink(cx + 1, cy + k) - ink(cx - 1, cy + k));
        gy += (k ? 1 : 2) * (ink(cx + k, cy + 1) - ink(cx + k, cy - 1));
      }
      const straight = Math.abs((px - X) * gx + (py - Y) * gy) / (Math.hypot(gx, gy) || 1);
      if (far * far - straight * straight < 1) far = straight;
    }
    const signed = ((inside ? 1 : -1) * far) / (FINE * CELLS) + SWELL;
    edge[n] = Math.abs(signed) < 1e-4 ? 1e-4 : signed;
  }

  // Air pressure: solve for a skin that is fixed at the outline and pushed out evenly.
  const air = new Float32Array(nx * ny);
  const beside = [1, -1, nx, -nx];
  const inner = [];
  for (let n = 0; n < edge.length; n++) if (edge[n] > 0) inner.push(n);
  const weight = Float32Array.from(inner, (n) =>
    beside.reduce((sum, b) => sum + (edge[n + b] < 0 ? 1 + Math.min(1, -edge[n + b] / STEP) * Math.min(40, STEP / edge[n]) : 1), 0),
  );
  const pump = 4 * STEP * STEP;
  for (let pass = 0; pass < 130; pass++)
    for (let k = 0; k < inner.length; k++) {
      const n = inner[k];
      // Outside neighbours are still 0 here.
      air[n] += ((pump + air[n + 1] + air[n - 1] + air[n + nx] + air[n - nx]) / weight[k] - air[n]) * 1.82;
    }
  for (let n = 0; n < edge.length; n++) {
    if (edge[n] > 0) continue;
    let slope = 0;
    let count = 0;
    for (const b of [...beside, nx + 1, nx - 1, 1 - nx, -1 - nx])
      if (edge[n + b] > 0) {
        slope += air[n + b] / edge[n + b];
        count++;
      }
    air[n] = edge[n] * (count ? slope / count : 0.3);
  }

  // Smooth reading between grid points. Leaves the value and its slope in `found`.
  const read = (grid) => (x, y) => {
    const u = clamp(x * CELLS - x0, 1, nx - 2);
    const v = clamp(y * CELLS - y0, 1, ny - 2);
    const i = Math.round(u);
    const j = Math.round(v);
    const a = u - i;
    const b = v - j;
    wx[0] = (0.5 - a) ** 2 / 2; wx[1] = 0.75 - a * a; wx[2] = (0.5 + a) ** 2 / 2;
    wy[0] = (0.5 - b) ** 2 / 2; wy[1] = 0.75 - b * b; wy[2] = (0.5 + b) ** 2 / 2;
    sx[0] = a - 0.5; sx[1] = -2 * a; sx[2] = a + 0.5;
    sy[0] = b - 0.5; sy[1] = -2 * b; sy[2] = b + 0.5;
    let value = 0;
    let gx = 0;
    let gy = 0;
    for (let q = 0; q < 3; q++)
      for (let p = 0; p < 3; p++) {
        const g = grid[(j + q - 1) * nx + i + p - 1];
        value += g * wx[p] * wy[q];
        gx += g * sx[p] * wy[q];
        gy += g * wx[p] * sy[q];
      }
    found.value = value;
    found.x = gx * CELLS;
    found.y = gy * CELLS;
    return found;
  };
  const airAt = read(air);
  const round = PUFF * PUFF;
  const skin = (x, y, flat) => {
    const z = flat * FLAT;
    const { value, x: gx, y: gy } = airAt(x, y);
    const gz = ((2 * z) / round) * FLAT;
    return ((z * z) / round - value) / Math.max(0.08, Math.sqrt(gx * gx + gy * gy + gz * gz));
  };
  const uphill = (x, y, flat) => {
    const { x: gx, y: gy } = airAt(x, y);
    const gz = ((2 * flat * FLAT) / round) * FLAT;
    const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    return [-gx / l, -gy / l, gz / l];
  };

  // One layer of cells sits exactly around the middle, so the outline comes out crisp.
  const deep = (Math.ceil((PUFF * Math.sqrt(air.reduce((a, b) => Math.max(a, b)))) / FLAT / SKIN) + 1.5) * SKIN;
  const near = PAD - 3;
  const box = [[(x0 + near) * STEP, (y0 + near) * STEP, -deep], [(x0 + nx - 1 - near) * STEP, (y1 - near) * STEP, deep]];
  const { points, index } = sculpt(skin, box, SKIN, uphill);
  const middle = m.width / (CELLS * FINE) / 2;
  const positions = [];
  const normals = [];
  for (const [x, y, flat] of points) {
    const slope = airAt(x, y);
    const n = [-slope.x, -slope.y, (2 * flat * FLAT) / round];
    const l = Math.hypot(...n) || 1;
    positions.push(x - middle, y, flat * FLAT);
    normals.push(n[0] / l, n[1] / l, n[2] / l);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);

  // Height of the ink in each column: what animals walk on.
  const tops = Array.from({ length: nx }, (_, i) => {
    for (let j = ny - 2; j >= 0; j--) {
      const [a, b] = [edge[j * nx + i], edge[(j + 1) * nx + i]];
      if (a > 0) return (y0 + j + a / (a - b)) * STEP;
    }
    return null;
  });
  const topAt = (x) => tops[Math.round(x * CELLS - x0)] ?? null;

  // The comfiest place to sit: high up, and close to the middle.
  let seat = [middle, 0];
  let comfort = -Infinity;
  tops.forEach((top, i) => {
    const x = (x0 + i) * STEP;
    const score = top === null ? -Infinity : top - Math.abs(x - middle) * 0.35;
    if (score > comfort) [comfort, seat] = [score, [x, top]];
  });

  const distance = read(edge);
  const reach = [x0 * STEP, (x0 + nx - 1) * STEP, y0 * STEP, y1 * STEP];
  return { geometry, middle, topAt, seat, reach, distance };
}

/* The balloon's skin ---------------------------------------------------------- */

const vertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalMatrix * normal;
    vView = -view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uRim;
  uniform vec2 uLight;
  uniform float uPuff;
  varying vec3 vNormal;
  varying vec3 vView;

  // A soft rectangular studio light, as seen reflected in the balloon.
  float softbox(vec2 p, vec2 centre, vec2 size, float blur) {
    vec2 q = abs(p - centre) - size + 0.09;
    return 1.0 - smoothstep(-blur, blur, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.09);
  }

  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    float facing = clamp(dot(n, v), 0.0, 1.0);
    vec3 r = reflect(-v, n);
    vec2 mirror = r.xy / (1.0 + max(r.z, -0.9));

    float lit = dot(n, normalize(vec3(-0.3 + uLight.x * 0.4, 0.62 + uLight.y * 0.3, 0.72))) * 0.5 + 0.5;
    vec3 deep = uColor * mix(uColor, vec3(0.62, 0.6, 0.78), 0.4) * 0.5;
    vec3 color = mix(deep, uColor, smoothstep(0.26, 0.9, lit));
    color += uColor * 0.2 * smoothstep(0.82, 1.0, lit);

    float edge = pow(1.0 - facing, 2.6);
    color += uRim * edge * (0.16 + 0.42 * clamp(-n.y * 0.7 + n.x * 0.5, 0.0, 1.0));

    vec2 shine = uLight * 0.16;
    color = mix(color, vec3(1.0), 0.8 * softbox(mirror, vec2(-0.3, 0.46) + shine, vec2(0.2, 0.085), 0.03));
    color = mix(color, vec3(1.0), 0.65 * softbox(mirror, vec2(0.05, 0.5) + shine, vec2(0.055, 0.075), 0.03));
    color = mix(color, vec3(1.0), 0.16 * softbox(mirror, vec2(0.42, -0.42) + shine, vec2(0.2, 0.1), 0.12));

    gl_FragColor = vec4(mix(uColor, color, uPuff), 1.0);
    #include <colorspace_fragment>
  }
`;

/* One letter on the page ------------------------------------------------------ */

const point = new THREE.Vector3();
const inverse = new THREE.Matrix4();

class Letter {
  constructor(glyph, node, index, colour, shared) {
    Object.assign(this, { glyph, node, index, x: 0, y: 0, size: 1 });
    const uniforms = { ...shared, uColor: { value: colour }, uPuff: { value: 0 } };
    this.mesh = new THREE.Mesh(glyph.geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms }));
    this.mesh.rotation.order = 'ZYX';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    // Every letter is a little different, so together they move like jelly.
    this.temper = 0.82 + ((index * 7919) % 97) / 97 * 0.36;
    const spring = (stiffness, damping, value = 0) => new Spring(value, stiffness * this.temper, damping);
    this.lean = spring(120, 7.5);
    this.turn = spring(90, 9);
    this.nod = spring(90, 9);
    this.slide = spring(110, 9);
    this.dip = spring(230, 11);
    this.puff = spring(120, 9, 0.04);
    this.pop = spring(150, 13, 1);
  }

  update(dt, view, left, top, pose) {
    const { size, glyph, mesh } = this;
    const lean = this.lean.step(dt);
    const dip = this.dip.step(dt);
    const puff = Math.max(0.03, this.puff.step(dt));
    const pop = Math.max(0.001, this.pop.step(dt));
    const squash = clamp(dip * 1.1, -0.16, 0.2) + pose.breathe;
    mesh.position.set(
      left + this.x + (glyph.middle + this.slide.step(dt)) * size - view.width / 2,
      view.height / 2 - top - this.y - (dip * 0.55 + (1 - pop) * 0.3) * size,
      0,
    );
    mesh.rotation.set(this.nod.step(dt), this.turn.step(dt), lean);
    mesh.scale.set(size * pop * (1 + squash * 0.35), size * pop * (1 - squash), size * puff);
    mesh.updateMatrix();
    mesh.material.uniforms.uPuff.value = clamp(puff, 0, 1);
    this.view = view;
  }

  /** A spot on the letter (in em) → where it is on the screen right now. */
  locate(x, y) {
    point.set(x - this.glyph.middle, y, 0).applyMatrix4(this.mesh.matrix);
    const nearer = this.view.eye / (this.view.eye - point.z);
    return { x: point.x * nearer + this.view.width / 2, y: this.view.height / 2 - point.y * nearer };
  }

  seat() {
    return { ...this.locate(...this.glyph.seat), angle: this.lean.value };
  }

  /** Is a ball touching this letter? Returns how deep, and which way is out. */
  touch(x, y, radius) {
    const { mesh, glyph, size, view } = this;
    if (Math.abs(x - view.width / 2 - mesh.position.x) > size || Math.abs(view.height / 2 - y - mesh.position.y) > size * 1.2) return null;
    point.set(x - view.width / 2, view.height / 2 - y, 0).applyMatrix4(inverse.copy(mesh.matrix).invert());
    const [lx, ly] = [point.x + glyph.middle, point.y];
    const [x0, x1, y0, y1] = glyph.reach;
    if (lx < x0 || lx > x1 || ly < y0 || ly > y1) return null;
    const edge = glyph.distance(lx, ly);
    const depth = radius + edge.value * size;
    if (depth <= 0) return null;
    const [ax, ay] = [-edge.x, -edge.y];
    const length = Math.hypot(ax, ay);
    if (length < 0.05) return { depth, nx: 0, ny: -1 };
    const [c, s] = [Math.cos(this.lean.value), Math.sin(this.lean.value)];
    return { depth, nx: (ax * c - ay * s) / length, ny: -(ax * s + ay * c) / length };
  }

  /** Something bumped into it at this speed (px/s); (nx, ny) points back at that thing. */
  bump(nx, ny, speed) {
    const force = Math.min(speed, 900) / 900;
    this.lean.velocity += nx * force * 3.2;
    this.dip.velocity += clamp(-ny, -0.5, 1) * force * 2.2;
  }

  press(force) {
    this.dip.velocity += force * 0.75;
  }
}

/* All of them ------------------------------------------------------------------ */

const cssColour = (text, target) => {
  const wide = text.match(/^color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)/);
  if (wide) target.setRGB(...wide.slice(1).map(Number), THREE.SRGBColorSpace);
  else target.set(text);
};

export class Letters {
  constructor(posters, rim) {
    this.scene = new THREE.Scene();
    this.light = new THREE.Vector2();
    this.shared = { uRim: rim, uLight: { value: this.light } };
    this.glyphs = new Map();
    this.sets = posters.map((poster) => ({ poster, letters: [], version: -1, live: false, onScreen: false }));
    this.seats = new Map();
    this.paint = 0;
  }

  /** Inflates one poster at a time, with pauses so the page never freezes. */
  async build(pause) {
    // Never inflate a stand-in font: wait for the real one, however slow the connection.
    const { fontWeight, fontFamily } = getComputedStyle(this.sets[0].poster.element);
    await document.fonts.load(`${fontWeight} 100px ${fontFamily.split(',')[0]}`);
    await pause();
    for (const set of this.sets) {
      const style = getComputedStyle(set.poster.element);
      const font = `${style.fontWeight} SIZE ${style.fontFamily}`;
      for (const char of new Set(set.poster.letters.map((node) => node.textContent))) {
        if (this.glyphs.has(char)) continue;
        await pause();
        this.glyphs.set(char, buildGlyph(char, font));
      }
      set.ready = true;
      if (set === this.sets[0]) this.first?.();
    }
  }

  /** Measures the flat letters again after they were rebuilt or resized. */
  layout(set) {
    const { poster } = set;
    const { element } = poster;
    const fresh = set.nodes !== poster.letters;
    element.classList.add('is-3d');
    set.version = poster.version;
    if (fresh) {
      set.letters.forEach(({ mesh }) => mesh.removeFromParent());
      set.nodes = poster.letters;
      set.words = [...element.querySelectorAll('.poster__word')].map((node) => ({ node, colour: new THREE.Color() }));
      const risen = element.classList.contains('is-risen');
      set.letters = poster.letters.map((node, i) => {
        const word = set.words.find((w) => w.node.contains(node));
        const letter = new Letter(this.glyphs.get(node.textContent), node, i, word.colour, this.shared);
        if (!risen) letter.pop.snap(0);
        if (set.live) letter.puff.snap(1);
        this.scene.add(letter.mesh);
        return letter;
      });
      set.live = true;
      set.since = risen ? performance.now() : null;
      set.painted = false;
      element.querySelectorAll('[data-perch]').forEach((seat) => this.seats.set(seat, set.letters[poster.letters.indexOf(seat.parentElement)]));
    }

    const box = element.getBoundingClientRect();
    const size = parseFloat(getComputedStyle(element).fontSize);
    const context = document.createElement('canvas').getContext('2d');
    const style = getComputedStyle(element);
    context.font = `${style.fontWeight} 200px ${style.fontFamily}`;
    const m = context.measureText('x');
    const baseline = ((m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 400) * size;
    set.size = size;
    set.lines = poster.lines.map((line) => ({ letters: set.letters.filter(({ node }) => line.contains(node)) }));
    for (const letter of set.letters) {
      const rect = letter.node.getBoundingClientRect();
      letter.size = size;
      letter.x = rect.left - box.left;
      letter.y = rect.top - box.top + rect.height / 2 + baseline;
    }
  }

  update(dt, view) {
    const { tilt, pointer, still, t, now } = view;
    this.paint += 1;
    let any = false;
    const steer = pointer.mouse && !still ? 1 : 0;
    const across = steer * clamp(pointer.x / view.width - 0.5, -0.5, 0.5);
    const along = steer * clamp(pointer.y / view.height - 0.5, -0.5, 0.5);
    this.light.x += (clamp(across * 2 - tilt.x * 1.6, -1.6, 1.6) - this.light.x) * Math.min(1, dt * 7);
    this.light.y += (clamp(-along * 2 + tilt.y * 1.4, -1.6, 1.6) - this.light.y) * Math.min(1, dt * 7);

    for (const set of this.sets) {
      if (!set.ready) continue;
      const { element } = set.poster;
      if (set.version !== set.poster.version) this.layout(set);
      const box = element.getBoundingClientRect();
      set.onScreen = box.bottom > -80 && box.top < view.height + 80 && box.width > 0;
      set.box = box;
      for (const { mesh } of set.letters) mesh.visible = set.onScreen;
      if (!set.onScreen) continue;
      any = true;

      if (!set.painted || view.repaint || this.paint % 3 === 0) {
        set.painted = true;
        for (const { node, colour } of set.words) cssColour(getComputedStyle(node).color, colour);
      }
      if (!set.since && element.classList.contains('is-risen')) set.since = now;

      for (const letter of set.letters) {
        const { index } = letter;
        if (set.since && now - set.since > index * 38) letter.pop.target = letter.puff.target = 1;
        const wave = still ? 0 : Math.sin(t * 1.5 - index * 0.55);
        const x = box.left + letter.x + letter.glyph.middle * letter.size;
        const toward = steer * clamp((pointer.x - x) / view.width, -1, 1);
        letter.lean.target = -tilt.x * 0.3 * letter.temper + wave * 0.012;
        letter.turn.target = tilt.x * 0.62 + across * 0.3 + toward * 0.22 + wave * 0.03;
        letter.nod.target = tilt.y * 0.6 + along * 0.32;
        letter.slide.target = tilt.x * 0.055;

        // Sweeping the cursor through the letters strums them.
        if (steer) {
          const near = 1 - Math.hypot(pointer.x - x, pointer.y - (box.top + letter.y - letter.size * 0.3)) / (letter.size * 0.55);
          if (near > 0) {
            letter.lean.velocity -= clamp(pointer.vx / 900, -1.6, 1.6) * near * dt * 16;
            letter.dip.velocity += clamp(pointer.vy / 900, -1.2, 1.2) * near * dt * 7;
          }
        }
        letter.update(dt, view, box.left, box.top, { breathe: wave * 0.008 });
      }
    }
    return any;
  }

  /** The 3D letter under a seat, if that poster is inflated already. */
  under(seat) {
    const letter = this.seats.get(seat);
    return letter?.mesh.visible && letter.view && letter.node.isConnected ? letter : null;
  }

  /** The line of lettering at a point on the screen, as something to run along. */
  lineAt(x, y) {
    for (const set of this.sets) {
      if (!set.onScreen || !set.live) continue;
      for (const line of set.lines) {
        const [first, last] = [line.letters[0], line.letters.at(-1)];
        const base = set.box.top + first.y;
        const left = set.box.left + first.x;
        const right = set.box.left + last.x + last.glyph.middle * 2 * set.size;
        if (y > base - set.size * 0.86 && y < base + set.size * 0.12 && x > left - 30 && x < right + 30) return { set, line, left, right, base };
      }
    }
    return null;
  }

  /** Top of the lettering around x: { y, letter }. */
  surface({ set, line, base }, x, spread) {
    let best = null;
    for (const letter of line.letters) {
      const from = set.box.left + letter.x;
      if (x + spread < from || x - spread > from + letter.glyph.middle * 2 * set.size) continue;
      for (const offset of [-spread, 0, spread]) {
        const top = letter.glyph.topAt((x + offset - from) / set.size);
        if (top !== null && (!best || base - top * set.size < best.y)) best = { y: base - top * set.size, letter };
      }
    }
    return best;
  }

  /** Letters currently on the screen, for falling animals to bounce off. */
  get solids() {
    return this.sets.flatMap((set) => (set.onScreen && set.live && set.since ? set.letters : []));
  }
}
