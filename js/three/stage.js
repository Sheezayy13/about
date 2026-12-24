/**
 * The stage: one see-through canvas over the whole page, where the animals live.
 *
 *   data-perch="<id>"   a seat for one animal (letters of the name, contact)
 *   data-companion      where the mood's animal waits in each section
 *   data-ledge          a row whose top line animals run along, following the cursor
 *
 * The current mood's animal follows the visitor's cursor; the others watch it.
 * In the "joy" mood all three follow. Now and then somebody jumps out of the screen.
 */
import * as THREE from 'three';
import { Spring } from '../lib/spring.js';
import { createRenderer, furLight, lightScene, reducedMotion, setFurDetail, shadowDisc } from './kit.js';
import { FLOOR, buildCharacter } from './characters.js';

const FOV = 18;
const CAST = ['calm', 'dreamy', 'bold'];
const CHASE_SECONDS = 2.6; // keep following this long after the cursor stops
const LEAP_SECONDS = 1.35;
const LEAP_EVERY = 11;
const FOLLOW_SIZE = 40; // px

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const root = document.documentElement;
const leads = (id) => root.dataset.mood === id || !CAST.includes(root.dataset.mood);
const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

export async function initStage({ moods, setMood }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'stage';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = createRenderer(canvas); // throws without WebGL, before anything is added to the page

  const scene = new THREE.Scene();
  lightScene(renderer, scene);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 20000);

  // Sculpt one animal at a time, so the page never freezes.
  const cast = [];
  for (const id of CAST) {
    await nextFrame();
    const character = buildCharacter(id);
    const shadow = shadowDisc();
    shadow.renderOrder = -1;
    shadow.visible = character.root.visible = false;
    scene.add(shadow, character.root);
    cast.push(Object.assign(character, {
      shadow,
      slot: null, // the element it sits on, or 'follow'
      order: cast.length,
      dx: new Spring(0, 95, 13),
      dy: new Spring(0, 95, 13),
      size: new Spring(0, 130, 14),
      hop: new Spring(0, 210, 11),
      squash: new Spring(0, 240, 12),
      yaw: new Spring(0, 60, 12),
      pitch: new Spring(0, 60, 12),
      headYaw: new Spring(0, 80, 13),
      leap: -1, // seconds into a leap, or -1
      blinkAt: 1.5 + Math.random() * 3,
      twitchAt: 2 + Math.random() * 4,
      entersAt: 0.25 + cast.length * 0.22,
      entered: reducedMotion.matches,
      x: 0, y: 0, vx: 0, px: 0, stride: cast.length,
    }));
  }
  document.body.append(canvas);

  let width = 0;
  let height = 0;
  let quality = 1; // lowered automatically on slower devices
  const resize = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * quality);
    renderer.setSize(width, height, false);
    // At z = 0 one unit is exactly one CSS pixel.
    camera.position.z = height / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
  resize();
  new ResizeObserver(resize).observe(canvas);

  const hero = document.querySelector('.hero');
  const contact = document.querySelector('#contact');
  let heroSeats;
  let contactSeats;
  const findSeats = () => {
    const seats = (scope) => Object.fromEntries(CAST.map((id) => [id, scope?.querySelector(`[data-perch="${id}"]`)]));
    heroSeats = seats(hero);
    contactSeats = seats(contact);
  };
  findSeats();
  document.addEventListener('seatschange', findSeats);
  const companions = [...document.querySelectorAll('[data-companion]')].map((slot) => ({ slot, section: slot.closest('section') }));

  const tintRim = () => {
    const probe = getComputedStyle(root).getPropertyValue('--m1').trim() || '#ffffff';
    furLight.uRim.value.set(probe).lerp(new THREE.Color(0xffffff), 0.35);
  };
  tintRim();

  /* Cursor ------------------------------------------------------------------ */

  const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, mouse: false, movedAt: -Infinity };
  const track = (event) => {
    Object.assign(pointer, { x: event.clientX, y: event.clientY, mouse: event.pointerType === 'mouse', movedAt: performance.now() });
  };
  window.addEventListener('pointermove', track, { passive: true });
  window.addEventListener('pointerdown', track, { passive: true });
  document.addEventListener('pointerleave', () => Object.assign(pointer, { mouse: false, movedAt: -Infinity }));

  const at = (x, y) => cast.find((c) => c.entered && c.slot !== 'follow' && c.px > 10 && Math.hypot(c.x - x, c.y - y) < c.px * 0.6);
  const isControl = (target) => target instanceof Element && target.closest('a, button, input, .site-header');

  const leap = (c) => {
    if (!c || reducedMotion.matches || c.leap >= 0) return;
    c.leap = 0;
    c.squash.velocity += 4;
  };

  window.addEventListener('click', (event) => {
    if (isControl(event.target)) return;
    const hit = at(event.clientX, event.clientY);
    if (!hit) return;
    const active = root.dataset.mood;
    if (hit.slot?.hasAttribute?.('data-companion')) setMood(moods[(moods.indexOf(active) + 1) % moods.length], event);
    else if (hit.id !== active) setMood(hit.id, event);
    else leap(hit);
  });

  document.addEventListener('moodchange', () => {
    tintRim();
    cast.filter((c) => leads(c.id)).forEach(leap);
  });

  /* Where is everybody? ------------------------------------------------------ */

  function slotFor(c, following) {
    const lead = leads(c.id);
    if (following && lead && c.leap < 0) return 'follow';
    const line = height * 0.6;
    if (contact && contact.getBoundingClientRect().top < line) return contactSeats[c.id];
    if ((c.id === root.dataset.mood || (lead && c.order === 0)) && hero.getBoundingClientRect().bottom < line) {
      const current = companions.filter(({ section }) => section.getBoundingClientRect().top < line).pop();
      if (current) return current.slot;
    }
    return heroSeats[c.id];
  }

  /** On a row they run along its line under the cursor; elsewhere they trail behind it. */
  function followTarget(c, ledge) {
    const place = leads('calm') && leads('bold') ? c.order : 0; // in "joy" they queue up
    if (ledge) {
      const box = ledge.getBoundingClientRect();
      const x = clamp(pointer.x - place * FOLLOW_SIZE * 0.95, box.left + FOLLOW_SIZE * 0.6, box.right - FOLLOW_SIZE * 0.6);
      return [x, box.top - (FLOOR * FOLLOW_SIZE) / 2];
    }
    const ahead = place ? cast[c.order - 1] : pointer;
    let dx = c.x - ahead.x;
    const dy = (c.y - ahead.y) * 1.2;
    const distance = Math.hypot(dx, dy) || 1;
    if (distance < 1.01) dx = 1;
    return [ahead.x + (dx / distance) * 42, ahead.y + (dy / distance) * 36];
  }

  // If frames keep taking too long, draw fewer pixels instead of stuttering.
  let slow = 0;
  const watchSpeed = (ms) => {
    slow = ms > 26 ? slow + 1 : Math.max(0, slow - 1);
    if (slow < 40 || quality <= 0.5) return;
    quality -= 0.25;
    slow = 0;
    resize();
  };

  const started = performance.now();
  let last = started;
  let nextLeap = 6;
  let drew = false;
  let ledge = null;

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const still = reducedMotion.matches;
    if (now - last < 500) watchSpeed(now - last);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = still ? 0 : now / 1000;
    furLight.uTime.value = t;
    const age = (now - started) / 1000;
    const following = !still && age > 2.4 && now - pointer.movedAt < CHASE_SECONDS * 1000;
    const looking = !still && (pointer.mouse || following);
    if (following) ledge = document.elementFromPoint(pointer.x, pointer.y)?.closest('[data-ledge]') ?? null;
    if (ledge && ledge.getBoundingClientRect().top < 110) ledge = null; // its line is behind the header

    const hovered = pointer.mouse ? at(pointer.x, pointer.y) : null;
    const overControl = hovered && isControl(document.elementFromPoint(pointer.x, pointer.y));
    root.classList.toggle('is-over-character', Boolean(hovered && !overControl));

    if (age > nextLeap) {
      nextLeap = age + LEAP_EVERY + Math.random() * 4;
      const seated = cast.filter((c) => c.root.visible && c.slot instanceof Element && !c.slot.hasAttribute('data-companion'));
      leap(seated[Math.floor(Math.random() * seated.length)]);
    }

    let any = false;
    for (const c of cast) {
      const slot = slotFor(c, following);
      if (!slot) continue;
      const follow = slot === 'follow';

      if (!c.entered) {
        if (age < c.entersAt) continue;
        c.entered = true;
        c.leap = 0; // everyone arrives by jumping into the page
      }

      let baseX;
      let baseY;
      let running = 0;
      if (follow) {
        c.size.target = FOLLOW_SIZE;
        if (c.slot !== 'follow') {
          c.hop.velocity += 7;
          c.y = clamp(c.y, -60, height + 60);
          c.x = clamp(c.x, -60, width + 60);
        }
        const [tx, ty] = followTarget(c, ledge);
        const mx = (tx - c.x) * (1 - Math.exp(-dt * 6.5));
        const my = (ty - c.y) * (1 - Math.exp(-dt * (ledge ? 11 : 6.5)));
        c.x += mx;
        c.y += my;
        c.vx = lerp(c.vx, mx / Math.max(dt, 0.001), Math.min(1, dt * 10));
        running = clamp(Math.hypot(mx, my) / Math.max(dt, 0.001) / 320, 0, 1);
        baseX = c.x;
        baseY = c.y;
      } else {
        const rect = slot.getBoundingClientRect();
        c.size.target = rect.width * (hovered === c ? 1.12 : 1);
        baseX = rect.left + rect.width / 2;
        baseY = rect.bottom - (FLOOR * c.size.target) / 2;
        if (slot !== c.slot && c.slot && !still) {
          // Bounce to the new seat, but never from further than one screen away.
          c.dx.value = clamp(c.x - baseX, -width, width);
          c.dy.value = clamp(clamp(c.y, -height * 0.4, height * 1.4) - baseY, -height * 1.4, height * 1.4);
          c.hop.velocity += 6;
        }
        c.vx = 0;
      }
      c.slot = slot;

      if (still || c.px === 0) c.size.snap();
      c.px = c.size.step(dt);
      const unit = Math.max(c.px, 0.001) / 2;

      if (c.hop.value < 0) {
        const impact = -c.hop.velocity;
        c.squash.velocity += Math.min(5, impact * 0.5);
        if (!follow && impact > 1) slot.press?.(Math.min(2.2, impact * 0.35));
        c.hop.value = 0;
        c.hop.velocity = Math.max(0, impact * 0.25);
      }
      c.hop.step(dt);
      c.squash.step(dt);
      c.stride += dt * (3 + running * 11);
      const gallop = Math.abs(Math.sin(c.stride)) * running * 0.5;

      if (!follow) {
        c.x = baseX + c.dx.step(dt);
        c.y = baseY + c.dy.step(dt);
      }

      // The leap: up and out toward the visitor, then back to its seat.
      let out = 0;
      let grow = 1;
      if (c.leap >= 0) {
        c.leap += dt;
        const k = c.leap / LEAP_SECONDS;
        out = Math.sin(Math.PI * smoothstep(k, 0, 1));
        if (!c.landed) grow = smoothstep(k, 0, 0.3); // first appearance
        if (k >= 1) {
          c.leap = -1;
          c.landed = true;
          c.squash.velocity += 5;
          slot.press?.(2.2);
        }
      }

      const lift = Math.max(0, c.hop.value) + gallop;
      const screenY = c.y - lift * unit;
      const margin = c.px * 3;
      c.root.visible = c.shadow.visible = screenY > -margin && screenY < height + margin && c.x > -margin && c.x < width + margin;
      if (!c.root.visible) continue;
      any = true;

      const far = camera.position.z;
      const near = follow ? unit * 1.6 : 0;
      const z = near + out * far * 0.62; // about 2.6 times bigger at the top of a leap
      const depth = 1 - z / far;
      const cx = (c.x - width / 2) * (1 - out * 0.12);
      const cy = (height / 2 - screenY) * (1 - out * 0.1) + out * unit * 0.8;
      c.root.position.set(cx * depth, cy * depth, z);
      c.root.scale.setScalar(unit * (1 - near / far) * grow);

      // The shadow stays on the page and softens as the animal comes closer.
      const away = lift + out * 2.4 + (follow && !ledge ? 0.35 : 0);
      c.shadow.position.set(c.x - width / 2 + unit * (0.12 + away * 0.3), height / 2 - c.y - unit * (0.72 + away * 0.35), -unit);
      c.shadow.scale.set(unit * (2.1 + away * 0.6) * grow, unit * (1.3 + away * 0.6) * grow, 1);
      if (c.close !== out > 0.1) {
        c.close = out > 0.1;
        c.furs.forEach((fur) => setFurDetail(fur, c.close));
      }
      if (c.whiskers) c.whiskers.opacity = 0.12 + out * 0.45; // lines can't get thinner, only fainter
      c.shadow.material.opacity = 0.6 / (1 + away * 0.8);

      const idle = t * 0.5 + c.order * 1.9;
      const lookX = looking ? clamp((pointer.x - c.x) / (width * 0.25), -1, 1) : still ? 0 : Math.sin(idle) * 0.5;
      const lookY = looking ? clamp((pointer.y - c.y) / (height * 0.35), -1, 1) : still ? 0 : Math.sin(idle * 0.7) * 0.25;
      const facing = clamp(c.vx / 340, -1, 1);
      c.yaw.target = follow ? facing * 1.05 : lookX * 0.25 * (1 - out);
      c.pitch.target = -out * 0.15;
      c.headYaw.target = follow ? lookX * 0.4 : lookX * 0.75 * (1 - out);

      const breathe = still ? 0 : Math.sin(t * 2.4 + c.order * 1.3) * 0.012;
      const squash = clamp(c.squash.value, -0.28, 0.28) + breathe - out * 0.05 - gallop * 0.12;
      c.figure.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
      c.figure.position.y = -FLOOR * squash;
      c.figure.rotation.set(c.pitch.step(dt), c.yaw.step(dt), -facing * 0.14 + Math.sin(c.stride) * running * 0.07);
      c.head.rotation.set(lookY * 0.32 * (1 - out), c.headYaw.step(dt), still ? 0 : Math.sin(t * 0.8 + c.order * 2) * 0.07);

      for (const eye of c.eyes) {
        const since = t - c.blinkAt;
        eye.scale.y = since > 0 && since < 0.16 ? Math.max(0.08, Math.abs(since - 0.08) / 0.08) : 1;
      }
      if (t > c.blinkAt + 0.16) c.blinkAt = t + 2 + Math.random() * 3.6;

      // One ear flicks now and then; both fold back when running.
      const twitch = t - c.twitchAt;
      c.ears.forEach((ear, i) => {
        const side = i ? 1 : -1;
        const flick = twitch > 0 && twitch < 0.35 && i === c.order % 2 ? Math.sin(twitch * 36) * 0.22 : 0;
        ear.rotation.z = ear.userData.rest - side * running * 0.25 + flick;
        ear.rotation.x = -running * 0.35 - out * 0.2;
      });
      if (twitch > 0.35) c.twitchAt = t + 2.5 + Math.random() * 5;

      const swing = Math.sin(c.stride * 2) * running;
      c.arms.forEach((arm, i) => {
        const side = i ? 1 : -1;
        arm.rotation.x = side * swing * 0.5 - out * 1.5;
        arm.rotation.z = arm.userData.rest + side * out * 0.7;
      });
    }

    if (any || drew) renderer.render(scene, camera);
    drew = any;
  }

  root.classList.add('has-stage');
  requestAnimationFrame(frame);
}
