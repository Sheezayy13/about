/**
 * Phone tilt. Reads which way is down from the motion sensor, leans the page's
 * headings with it, and shares it with the 3D stage through `tilt`.
 *
 * Android just works. iPhones ask for permission, and only after a tap, so a
 * [data-tilt-button] is shown there. Sensors need https.
 */
import { Spring } from '../lib/spring.js';

export const tilt = {
  live: false, // the sensor is sending
  x: 0, // -1 … 1, leaning left … right
  y: 0, // -1 … 1, top edge away … toward the visitor, compared to how they normally hold it
  gx: 0, // pull of gravity across the screen (right is positive)
  gy: 1, // … and down the screen
  tipped: false, // steep enough for things to slide off
  level: true, // back to normal
};

const LEANING = '.section__title, .hero__tagline, .side__title, .fact__value, .skill-group__items, .timeline__org, .contact__text';
const { min, max, abs, sin, cos, PI } = Math;
const clamp = (value, limit = 1) => max(-limit, min(limit, value));

const raw = { x: 0, y: 1 };
const normal = { x: 0, y: null }; // how the visitor holds the phone; follows them slowly

function read(event) {
  if (event.beta === null || event.gamma === null) return;
  const beta = (event.beta * PI) / 180;
  const gamma = (event.gamma * PI) / 180;
  // Gravity in the phone's own axes, then turned to match the screen.
  const right = cos(beta) * sin(gamma);
  const up = -sin(beta);
  const angle = ((screen.orientation?.angle ?? window.orientation ?? 0) * PI) / 180;
  raw.x = right * cos(angle) - up * sin(angle);
  raw.y = -(right * sin(angle) + up * cos(angle));
  if (tilt.live) return;
  tilt.live = true;
  tilt.gx = raw.x;
  tilt.gy = normal.y = raw.y;
  document.documentElement.classList.add('has-tilt');
  document.querySelectorAll('[data-tilt-button]').forEach((button) => (button.hidden = true));
  document.querySelectorAll('[data-tilt-hint]').forEach((hint) => (hint.hidden = false));
  follow();
}

function follow() {
  const visible = new Set();
  const observer = new IntersectionObserver((entries) =>
    entries.forEach(({ target, isIntersecting }) => (isIntersecting ? visible.add(target) : visible.delete(target))),
  );
  document.querySelectorAll(LEANING).forEach((element) => {
    observer.observe(element);
  });
  const lean = new Spring(0, 120, 9);
  let shown = 0;
  let last = performance.now();

  const frame = (now) => {
    requestAnimationFrame(frame);
    const dt = min(0.05, (now - last) / 1000);
    last = now;
    const ease = 1 - Math.exp(-dt * 16);
    tilt.gx += (raw.x - tilt.gx) * ease;
    tilt.gy += (raw.y - tilt.gy) * ease;
    normal.x = clamp(normal.x + (tilt.gx - normal.x) * dt * 0.04, 0.35);
    normal.y += (tilt.gy - normal.y) * dt * 0.16;
    const side = tilt.gx - normal.x;
    tilt.x = clamp((abs(side) < 0.03 ? 0 : side) / 0.5);
    tilt.y = clamp((tilt.gy - normal.y) / 0.6);
    tilt.tipped = abs(side) > 0.3 || tilt.gy < -0.2;
    tilt.level = abs(side) < 0.17 && tilt.gy > -0.08;

    lean.target = tilt.x;
    lean.step(dt);
    if (abs(lean.value - shown) < 0.004) return;
    shown = lean.value;
    visible.forEach((element) => (element.style.transform = `translateX(${(shown * 4).toFixed(1)}px) skewX(${(shown * -11).toFixed(2)}deg)`));
  };
  requestAnimationFrame(frame);
}

export function initTilt() {
  const Sensor = window.DeviceOrientationEvent;
  if (!Sensor || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  window.addEventListener('deviceorientation', read);

  const button = document.querySelector('[data-tilt-button]');
  if (!button || typeof Sensor.requestPermission !== 'function' || !window.matchMedia('(pointer: coarse)').matches) return;
  const offer = () => (button.hidden = tilt.live);
  button.addEventListener('click', () => Sensor.requestPermission().catch(() => {}).then(() => (button.hidden = true)));
  // Works without a tap when the visitor already said yes on this visit.
  Sensor.requestPermission().then((answer) => answer !== 'granted' && offer(), offer);
}
