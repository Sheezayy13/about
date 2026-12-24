/**
 * The stage: one see-through canvas over the whole page, where the balloon
 * letters and the animals live.
 *
 *   data-perch="<id>"   a seat for one animal (letters of the name, contact)
 *   data-companion      where the mood's animal waits in each section
 *   data-ledge          a row whose top line animals run along, following the cursor
 *
 * The current mood's animal follows the visitor's cursor, running along the tops
 * of big letters; the others watch it. In the "joy" mood all three follow.
 * They can be picked up and thrown, and they slide off when a phone is tilted.
 */
import * as THREE from 'three';
import { Spring } from '../lib/spring.js';
import { tilt } from '../features/tilt.js';
import { createRenderer, furLight, lightScene, reducedMotion, setFurDetail, shadowDisc } from './kit.js';
import { FLOOR, buildCharacter } from './characters.js';
import { Letters } from './letters.js';
import { release, tumble } from './tumble.js';

const FOV = 18;
const CAST = ['calm', 'dreamy', 'bold'];
const CHASE_SECONDS = 4; // keep following this long after the cursor stops
const LEAP_SECONDS = 1.35;
const LEAP_EVERY = 11;
const FOLLOW_SIZE = 40; // px
const REACH = 38; // px between the cursor and whoever follows it

/* Little things they do when nobody is looking, in seconds */
const HABITS = {
  calm: [['rock', 1.8], ['wave', 1.5], ['nod', 1.2]],
  dreamy: [['bounce', 1.1], ['sniff', 1.4], ['wave', 1.3]],
  bold: [['paw', 1.5], ['stretch', 1.6], ['nod', 1.2]],
};

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const root = document.documentElement;
const leads = (id) => root.dataset.mood === id || !CAST.includes(root.dataset.mood);
const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 0));

export async function initStage({ moods, setMood, posters }) {
  const canvas = document.createElement('canvas');
  canvas.className = 'stage';
  canvas.setAttribute('aria-hidden', 'true');
  const renderer = createRenderer(canvas); // throws without WebGL, before anything is added to the page
  renderer.autoClear = false;

  const scene = new THREE.Scene();
  lightScene(renderer, scene);
  const camera = new THREE.PerspectiveCamera(FOV, 1, 10, 20000);
  const letters = new Letters(posters, furLight.uRim);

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
  document.body.append(canvas);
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

  /* The animals ------------------------------------------------------------- */

  const cast = [];
  const addAnimal = (id, age) => {
    const character = buildCharacter(id);
    const shadow = shadowDisc();
    shadow.renderOrder = -1;
    shadow.visible = character.root.visible = false;
    scene.add(shadow, character.root);
    const order = CAST.indexOf(id);
    cast.push(Object.assign(character, {
      shadow,
      order,
      slot: null, // the element it sits on, or 'follow'
      loose: null, // set while falling or being held (tumble.js)
      dx: new Spring(0, 95, 13),
      dy: new Spring(0, 95, 13),
      size: new Spring(0, 130, 14),
      hop: new Spring(0, 210, 11),
      squash: new Spring(0, 240, 12),
      angle: new Spring(0, 90, 11),
      yaw: new Spring(0, 90, 13),
      pitch: new Spring(0, 60, 12),
      headYaw: new Spring(0, 110, 15),
      headPitch: new Spring(0, 110, 15),
      lean: new Spring(0, 110, 11),
      paw: new Spring(0, 150, 13), // reaching out for the cursor
      panic: new Spring(0, 90, 13), // arms up, falling
      joy: new Spring(0, 90, 15), // being petted
      leap: -1, // seconds into a leap, or -1
      habit: null,
      habitAt: age + 3 + order * 1.7,
      blinkAt: 1.5 + Math.random() * 3,
      twitchAt: 2 + Math.random() * 4,
      entersAt: age + 0.05 + order * 0.12,
      entered: reducedMotion.matches,
      x: 0, y: 0, vx: 0, vy: 0, px: 0, stride: order,
    }));
  };

  /* Cursor ------------------------------------------------------------------ */

  const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2, vx: 0, vy: 0, mouse: false, movedAt: -Infinity };
  const trail = { x: pointer.x, y: pointer.y };
  let held = null;
  let dragged = 0;
  const onPointer = (event) => {
    const mouse = event.pointerType === 'mouse';
    if (!pointer.mouse && mouse) Object.assign(trail, { x: event.clientX, y: event.clientY });
    Object.assign(pointer, { x: event.clientX, y: event.clientY, mouse, movedAt: performance.now() });
    if (held) dragged += Math.abs(event.movementX) + Math.abs(event.movementY);
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('pointerleave', () => Object.assign(pointer, { mouse: false, movedAt: -Infinity }));

  const at = (x, y) => cast.find((c) => c.entered && c.slot !== 'follow' && c.px > 10 && Math.hypot(c.x - x, c.y - y) < c.px * 0.6);
  const isControl = (target) => target instanceof Element && target.closest('a, button, input, .site-header');

  const leap = (c) => {
    if (!c || reducedMotion.matches || c.leap >= 0 || c.loose) return;
    c.leap = 0;
    c.squash.velocity += 4;
  };

  // Pick one up with the mouse, and throw it.
  window.addEventListener('pointerdown', (event) => {
    onPointer(event);
    dragged = 0;
    if (event.pointerType !== 'mouse' || event.button || reducedMotion.matches || isControl(event.target)) return;
    held = at(event.clientX, event.clientY) ?? null;
  }, { passive: true });
  window.addEventListener('mousedown', (event) => held && event.preventDefault());
  const drop = () => {
    if (held?.loose) held.loose.held = false;
    held = null;
    root.classList.remove('is-holding');
  };
  window.addEventListener('pointerup', drop);
  window.addEventListener('pointercancel', drop);
  window.addEventListener('blur', drop);

  window.addEventListener('click', (event) => {
    if (dragged > 8 || isControl(event.target)) return;
    const hit = at(event.clientX, event.clientY);
    if (!hit) return;
    const active = root.dataset.mood;
    if (hit.slot?.hasAttribute?.('data-companion')) setMood(moods[(moods.indexOf(active) + 1) % moods.length], event);
    else if (hit.id !== active) setMood(hit.id, event);
    else leap(hit);
  });

  let repaintUntil = 0;
  document.addEventListener('moodchange', () => {
    tintRim();
    repaintUntil = performance.now() + 1200;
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

  /** Where a seat is right now, following its letter if that has moved. */
  function place(slot) {
    const letter = letters.under(slot);
    const box = slot.getBoundingClientRect();
    return letter ? { ...letter.seat(), width: box.width, letter } : { x: box.left + box.width / 2, y: box.bottom, angle: 0, width: box.width, letter: null };
  }
  const press = (slot, letter, force) => (letter ? letter.press(force) : slot.press?.(force));

  /**
   * On big letters and rows they run along the top, right under the cursor.
   * Elsewhere they trail behind it. In "joy" they queue up.
   */
  function followTarget(c, track) {
    const queue = leads('calm') && leads('bold') ? c.order : 0;
    const feet = (FLOOR * FOLLOW_SIZE) / 2;
    if (track) {
      const x = clamp(pointer.x + pointer.vx * 0.05 - queue * FOLLOW_SIZE * 0.95, track.left + FOLLOW_SIZE * 0.4, track.right - FOLLOW_SIZE * 0.4);
      if (!track.line) return [x, track.y - feet, null];
      const ground = letters.surface(track, c.x, FOLLOW_SIZE * 0.22);
      return [x, (ground?.y ?? track.base - track.set.size * 0.5) - feet, ground?.letter ?? null];
    }
    const ahead = queue ? cast[c.order - 1] : { x: pointer.x + pointer.vx * 0.06, y: pointer.y + pointer.vy * 0.06 };
    let dx = c.x - ahead.x;
    const dy = c.y - ahead.y;
    const distance = Math.hypot(dx, dy) || 1;
    if (distance < 1.01) dx = 1;
    return [ahead.x + (dx / distance) * REACH, ahead.y + (dy / distance) * REACH, null];
  }

  /** Never stand right in front of a seated friend: stop beside it. */
  function makeRoom(c, x, y) {
    for (const friend of cast) {
      if (friend === c || !friend.root.visible || !(friend.slot instanceof Element) || Math.abs(friend.y - y) > FOLLOW_SIZE) continue;
      const room = (FOLLOW_SIZE + friend.px) * 0.5;
      if (Math.abs(x - friend.x) < room) return friend.x + (c.x < friend.x ? -room : room);
    }
    return x;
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
  let nextLeap = 8;
  let drew = false;
  let track = null;
  let wasTipped = false;

  function frame(now) {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    const still = reducedMotion.matches;
    if (now - last < 500) watchSpeed(now - last);
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    const t = still ? 0 : now / 1000;
    furLight.uTime.value = t;
    const age = (now - started) / 1000;

    // Cursor speed, smoothed: lets them run to where it is going, not where it was.
    const smooth = Math.min(1, dt * 18);
    pointer.vx += ((pointer.x - trail.x) / dt - pointer.vx) * smooth;
    pointer.vy += ((pointer.y - trail.y) / dt - pointer.vy) * smooth;
    trail.x = pointer.x;
    trail.y = pointer.y;
    const rest = (now - pointer.movedAt) / 1000;
    const speed = Math.hypot(pointer.vx, pointer.vy);

    const lettersOnScreen = letters.update(dt, { width, height, eye: camera.position.z, tilt, pointer, still, t, now, repaint: now < repaintUntil });

    const following = !still && !held && age > 2 && rest < CHASE_SECONDS && !tilt.tipped;
    const looking = !still && (pointer.mouse || following);
    if (following) {
      track = letters.lineAt(pointer.x, pointer.y);
      if (!track) {
        const box = document.elementFromPoint(pointer.x, pointer.y)?.closest('[data-ledge]')?.getBoundingClientRect();
        if (box) track = { left: box.left, right: box.right, y: box.top };
      }
      if (track && (track.y ?? track.base - track.set.size * 0.7) < 110) track = null; // behind the header
    }

    const hovered = pointer.mouse && !held ? at(pointer.x, pointer.y) : null;
    const overControl = hovered && isControl(document.elementFromPoint(pointer.x, pointer.y));
    root.classList.toggle('is-over-character', Boolean(hovered && !overControl));

    if (held && !held.loose && dragged > 8) {
      release(held);
      held.loose.held = true;
      held.leap = -1;
      held.landed = true;
      root.classList.add('is-holding');
    }

    // Tilted far enough: everyone in view loses their grip, one after another.
    if (tilt.tipped && !wasTipped) cast.forEach((c, i) => (c.slipsAt = now + i * 130));
    wasTipped = tilt.tipped;
    if (tilt.tipped)
      for (const c of cast)
        if (!c.loose && c.entered && c.root.visible && c.leap < 0 && now > c.slipsAt) {
          release(c, tilt.gx * 120, -60);
          c.px = c.size.value;
        }

    if (age > nextLeap) {
      nextLeap = age + LEAP_EVERY + Math.random() * 4;
      const seated = cast.filter((c) => c.root.visible && c.slot instanceof Element && !c.slot.hasAttribute('data-companion'));
      leap(seated[Math.floor(Math.random() * seated.length)]);
    }

    const floor = Math.min(height, window.innerHeight);
    tumble(cast, letters, { dt, width, height: floor, gx: tilt.live ? tilt.gx : 0, gy: tilt.live ? tilt.gy : 1, tipped: tilt.tipped, pointer });

    let any = false;
    for (const c of cast) {
      const slot = slotFor(c, following);
      if (!slot) continue;

      if (!c.entered) {
        if (age < c.entersAt) continue;
        c.entered = true;
        c.leap = 0; // everyone arrives by jumping into the page
      }

      // Back on its feet and the phone is level again: climb home.
      if (c.loose && !c.loose.held && (tilt.live ? tilt.level : true) && (c.loose.calm > 0.55 || c.loose.age > 6 || (tilt.live && c.loose.age > 1.2 && c.loose.touching > 0))) {
        c.loose = null;
        c.angle.value = Math.atan2(Math.sin(c.angle.value), Math.cos(c.angle.value));
        c.vx = c.vy = 0;
        c.returning = true;
      }

      const { loose } = c;
      const follow = !loose && slot === 'follow';
      let seat = null;
      let running = 0;
      let push = 0; // speeding up or slowing down, for leaning into it

      if (loose) {
        c.slot = 'loose';
      } else if (follow) {
        c.size.target = FOLLOW_SIZE;
        if (c.slot !== 'follow') {
          c.hop.velocity += 7;
          c.y = clamp(c.y, -60, height + 60);
          c.x = clamp(c.x, -60, width + 60);
          c.vx = c.vy = 0;
          c.stepped = null;
        }
        const [wish, ty, letter] = followTarget(c, track);
        const tx = makeRoom(c, wish, ty);
        // Critically damped, and matched to the cursor's own speed: quick, but never jittery.
        const before = c.vx;
        const matched = clamp(1 - rest * 8, 0, 1) * 0.55;
        for (let i = 0; i < 2; i++) {
          const h = dt / 2;
          const kx = 13;
          const ky = track ? 21 : 13;
          c.vx += (kx * kx * (tx - c.x) - 2 * kx * (c.vx - pointer.vx * matched)) * h;
          c.vy += (ky * ky * (ty - c.y) - 2 * ky * (c.vy - (track ? 0 : pointer.vy * matched))) * h;
          c.x += c.vx * h;
          c.y += c.vy * h;
        }
        push = (c.vx - before) / dt;
        running = clamp((Math.hypot(c.vx, track ? c.vy * 0.3 : c.vy) - 25) / 380, 0, 1);
        if (letter && letter !== c.stepped) {
          if (c.stepped) c.hop.velocity += 1.5 + running * 3.5;
          letter.press(0.9 + running * 0.8);
          c.stepped = letter;
        }
        c.angle.target = track?.line ? (letter?.lean.value ?? 0) * 0.5 : 0;
      } else {
        seat = place(slot);
        c.size.target = seat.width * (hovered === c ? 1.14 : 1);
        c.angle.target = seat.angle;
        const up = (FLOOR * c.size.target) / 2;
        seat.x -= Math.sin(seat.angle) * up;
        seat.y -= Math.cos(seat.angle) * up;
        if ((slot !== c.slot && c.slot && !still) || c.returning) {
          // Bounce to the new seat, but never from further than one screen away.
          c.dx.value = clamp(c.x - seat.x, -width, width);
          c.dy.value = clamp(clamp(c.y, -height * 0.4, height * 1.4) - seat.y, -height * 1.4, height * 1.4);
          c.hop.velocity += 7;
        }
        c.vx = c.vy = 0;
      }
      if (!loose) c.slot = slot;
      c.returning = false;

      if (still || c.px === 0) c.size.snap();
      c.px = c.size.step(dt);
      const unit = Math.max(c.px, 0.001) / 2;
      if (!loose) c.angle.step(dt);

      if (c.hop.value < 0) {
        const impact = -c.hop.velocity;
        c.squash.velocity += Math.min(5, impact * 0.5);
        if (seat && impact > 1) press(slot, seat.letter, Math.min(2.2, impact * 0.35));
        c.hop.value = 0;
        c.hop.velocity = Math.max(0, impact * 0.25);
      }
      if (loose) c.hop.snap(0);
      c.hop.step(dt);
      c.squash.step(dt);
      c.stride += dt * (3 + running * 15);
      const gallop = Math.abs(Math.sin(c.stride)) * running * 0.45;

      if (seat) {
        c.x = seat.x + c.dx.step(dt);
        c.y = seat.y + c.dy.step(dt);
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
          if (seat) press(slot, seat.letter, 2.2);
        }
      }

      const lift = Math.max(0, c.hop.value) + gallop;
      const screenY = c.y - lift * unit;
      const margin = c.px * 3;
      c.root.visible = c.shadow.visible = screenY > -margin && screenY < height + margin && c.x > -margin && c.x < width + margin;
      if (!c.root.visible) {
        if (loose && !loose.held) c.loose = null;
        continue;
      }
      any = true;

      const far = camera.position.z;
      const near = follow ? unit * 1.6 : 0;
      const z = near + out * far * 0.62; // about 2.6 times bigger at the top of a leap
      const depth = 1 - z / far;
      const cx = (c.x - width / 2) * (1 - out * 0.12);
      const cy = (height / 2 - screenY) * (1 - out * 0.1) + out * unit * 0.8;
      c.root.position.set(cx * depth, cy * depth, z);
      c.root.rotation.z = c.angle.value;
      c.root.scale.setScalar(unit * (1 - near / far) * grow);

      // The shadow stays on the page and softens as the animal comes closer.
      const away = lift + out * 2.4 + (follow && !track ? 0.35 : 0) + (loose ? 0.5 : 0);
      c.shadow.position.set(c.x - width / 2 + unit * (0.12 + away * 0.3), height / 2 - c.y - unit * (0.72 + away * 0.35), -unit);
      c.shadow.scale.set(unit * (2.1 + away * 0.6) * grow, unit * (1.3 + away * 0.6) * grow, 1);
      if (c.close !== out > 0.1) {
        c.close = out > 0.1;
        c.furs.forEach((fur) => setFurDetail(fur, c.close));
      }
      if (c.whiskers) c.whiskers.opacity = 0.12 + out * 0.45; // lines can't get thinner, only fainter
      c.shadow.material.opacity = 0.6 / (1 + away * 0.8);

      /* Mood of the moment ---------------------------------------------------- */

      const petted = hovered === c && seat;
      const [px, py] = [pointer.x - c.x, pointer.y - c.y];
      const gap = Math.hypot(px, py);
      // It wants the cursor: reaches for it when close, or once it has caught up with it.
      const wants = looking && !petted && !loose && out < 0.1 && ((seat && gap < c.px * 2.6) || (follow && rest > 0.35 && rest < 3.2));
      c.paw.target = wants ? 1 : 0;
      c.joy.target = petted ? 1 : 0;
      c.panic.target = loose && (loose.held || Math.hypot(loose.vx, loose.vy) > 150) ? 1 : 0;
      const [paw, joy, panic] = [c.paw.step(dt), c.joy.step(dt), c.panic.step(dt)];
      const side = px >= 0 ? 1 : 0;

      const idle = seat && !petted && !wants && !still && out === 0;
      if (idle && !c.habit && age > c.habitAt) {
        const [name, length] = HABITS[c.id][Math.floor(Math.random() * HABITS[c.id].length)];
        c.habit = { name, length, time: 0 };
        c.friend = cast[(c.order + 1 + Math.floor(Math.random() * 2)) % cast.length];
      }
      if (c.habit) {
        c.habit.time += dt;
        if (c.habit.time > c.habit.length || !idle) {
          c.habit = null;
          c.habitAt = age + 1.4 + Math.random() * 3.2;
        }
      }
      const habit = c.habit?.name;
      const h = c.habit ? c.habit.time / c.habit.length : 0;
      const swell = c.habit ? Math.sin(Math.PI * h) : 0; // 0 → 1 → 0
      if (habit === 'bounce' && Math.floor(h * 3) !== c.beat) {
        c.beat = Math.floor(h * 3);
        c.hop.velocity += 4.5;
      } else if (!c.habit) c.beat = -1;

      // Between cursor visits they glance around, and at each other.
      const glance = habit === 'nod' && c.friend?.root.visible ? clamp((c.friend.x - c.x) / (width * 0.12), -1, 1) : Math.sin(t * 0.5 + c.order * 1.9) * 0.5;
      const lookX = looking ? clamp(px / (60 + Math.abs(px) * 0.75), -1, 1) : still ? 0 : glance;
      const lookY = looking ? clamp(py / (60 + Math.abs(py) * 0.75), -1, 1) : still ? 0 : Math.sin(t * 0.35 + c.order) * 0.2;
      const facing = clamp(c.vx / 300, -1, 1);
      c.yaw.target = loose ? 0 : follow ? facing * 1.1 + (1 - Math.abs(facing)) * lookX * 0.45 : (looking ? lookX * 0.4 : lookX * 0.2) * (1 - out);
      c.pitch.target = -out * 0.15 + panic * -0.1;
      c.headYaw.target = follow ? lookX * 0.55 * (1 - Math.abs(facing) * 0.6) : lookX * 0.8 * (1 - out) * (1 - panic);
      c.headPitch.target = (lookY * 0.42 + (habit === 'nod' ? Math.sin(h * Math.PI * 4) * 0.16 : 0)) * (1 - out);
      c.lean.target = follow ? clamp(-push / 5200, -0.3, 0.3) - facing * 0.13 : wants ? -lookX * 0.13 : habit === 'rock' ? Math.sin(h * Math.PI * 4) * 0.2 * swell : 0;

      const breathe = still ? 0 : Math.sin(t * 2.4 + c.order * 1.3) * 0.012;
      const purr = joy * Math.sin(t * 46) * 0.006;
      const stretch = habit === 'stretch' ? swell * -0.13 : 0;
      const squash = clamp(c.squash.value, -0.28, 0.28) + breathe + purr + stretch + joy * 0.05 - out * 0.05 - gallop * 0.14 - panic * 0.05;
      c.figure.scale.set(1 + squash * 0.6, 1 - squash, 1 + squash * 0.6);
      c.figure.position.y = -FLOOR * squash;
      c.figure.rotation.set(c.pitch.step(dt), c.yaw.step(dt), c.lean.step(dt) + Math.sin(c.stride) * running * 0.08);
      c.head.rotation.set(
        c.headPitch.step(dt) + joy * 0.12,
        c.headYaw.step(dt),
        (still ? 0 : Math.sin(t * 0.8 + c.order * 2) * 0.07) + joy * (0.2 * Math.sin(t * 2.2) - lookX * 0.12) + (habit === 'wave' ? swell * 0.16 : 0),
      );

      // Blinks; eyes stay happily shut while petted.
      for (const eye of c.eyes) {
        const since = t - c.blinkAt;
        const blink = since > 0 && since < 0.16 ? Math.max(0.08, Math.abs(since - 0.08) / 0.08) : 1;
        eye.scale.y = Math.max(0.1, Math.min(blink, 1 - joy * 0.92) * (1 + panic * 0.14));
      }
      if (t > c.blinkAt + 0.16) c.blinkAt = t + 2 + Math.random() * 3.6;
      const sniff = habit === 'sniff' ? Math.sin(t * 30) * swell : c.id === 'dreamy' && !still ? Math.sin(t * 17) * 0.3 * Math.max(0, Math.sin(t * 0.9)) : 0;
      c.nose.scale.y = (c.nose.userData.rest ??= c.nose.scale.y) * (1 + sniff * 0.22);

      // One ear flicks now and then; both fold back when running and fly up when falling.
      const twitch = t - c.twitchAt;
      c.ears.forEach((ear, i) => {
        const s = i ? 1 : -1;
        const flick = twitch > 0 && twitch < 0.35 && i === c.order % 2 ? Math.sin(twitch * 36) * 0.22 : 0;
        ear.rotation.z = ear.userData.rest - s * (running * 0.25 + joy * 0.22) + flick + c.lean.value * 0.6;
        ear.rotation.x = -running * 0.4 - out * 0.2 + panic * 0.25;
      });
      if (twitch > 0.35) c.twitchAt = t + 2 + Math.random() * 4;

      const swing = Math.sin(c.stride * 2) * running;
      c.arms.forEach((arm, i) => {
        const s = i ? 1 : -1;
        const reaching = i === side ? paw : 0;
        const wave = (habit === 'wave' && i === c.order % 2) || (habit === 'paw' && i === 0) ? swell : 0;
        const flail = panic * Math.sin(t * 21 + i * 2.1);
        arm.rotation.x = s * swing * 0.65 - out * 1.5 - reaching * (1.25 + Math.sin(t * 9) * 0.28) - wave * (habit === 'paw' ? 1.3 + Math.sin(t * 13) * 0.4 : 2.1) - panic * 1.9 + flail * 0.45;
        arm.rotation.z = arm.userData.rest + s * (out * 0.7 + reaching * 0.3 + wave * (0.45 + Math.sin(t * 12) * 0.3) + panic * 0.75 + flail * 0.25);
      });
    }

    if (any || lettersOnScreen || drew) {
      renderer.clear();
      renderer.render(letters.scene, camera);
      renderer.clearDepth(); // animals are always in front of the lettering
      renderer.render(scene, camera);
    }
    drew = any || lettersOnScreen;
  }

  // The name inflates first, then the animals arrive on it, then the other titles.
  const nameReady = new Promise((resolve) => (letters.first = resolve));
  const inflating = letters.build(nextFrame);
  inflating.catch((error) => console.warn('Flat lettering only:', error));
  await Promise.race([nameReady, inflating.catch(() => {}), new Promise((resolve) => setTimeout(resolve, 2500))]);
  requestAnimationFrame(frame);
  for (const id of CAST) {
    await nextFrame();
    addAnimal(id, (performance.now() - started) / 1000);
  }
  root.classList.add('has-stage');
}
