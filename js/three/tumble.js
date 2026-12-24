/**
 * What happens to an animal that is no longer sitting: gravity, the edges of the
 * screen, the other animals, and the real outlines of the letters.
 * Positions are in screen pixels, y down. `angle` is counter-clockwise.
 */
const GRAVITY = 2300;
const STEPS = 4;
const TOP = 70; // the header
const BODY = 0.43; // radius, compared to the animal's size

const turn = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle));

export function release(c, vx = 0, vy = 0) {
  c.loose = { vx, vy, spin: 0, touching: 0, calm: 0, age: 0, stuck: 0, past: false, held: false };
  c.angle.velocity = 0;
}

function hit(c, nx, ny, depth, letter) {
  const { loose } = c;
  c.x += nx * depth;
  c.y += ny * depth;
  const into = loose.vx * nx + loose.vy * ny;
  loose.touching = 0.12;
  if (into < 0) {
    const bounce = into < -150 ? 0.42 : 0;
    loose.vx -= into * (1 + bounce) * nx;
    loose.vy -= into * (1 + bounce) * ny;
    if (into < -110) {
      c.squash.velocity += Math.min(5, -into / 170);
      letter?.bump(nx, ny, -into);
    }
  }
  const along = loose.vx * -ny + loose.vy * nx;
  loose.spin += (-along / (c.px * BODY) - loose.spin) * 0.12;
}

export function tumble(cast, letters, { dt, width, height, gx, gy, tipped, pointer }) {
  const loose = cast.filter((c) => c.loose);
  if (!loose.length) return;
  const h = dt / STEPS;
  const solids = letters?.solids ?? [];

  for (let step = 0; step < STEPS; step++) {
    for (const c of loose) {
      const body = c.loose;
      const r = c.px * BODY;
      if (body.held) {
        // Dangling from the cursor by a short, stretchy string
        const pull = 1 - Math.exp(-h * 26);
        const [mx, my] = [(pointer.x - c.x) * pull, (pointer.y + c.px * 0.2 - c.y) * pull];
        c.x += mx;
        c.y += my;
        body.vx += (mx / h - body.vx) * 0.25;
        body.vy += (my / h - body.vy) * 0.25;
        const swing = Math.max(-0.9, Math.min(0.9, -body.vx / 900));
        body.spin += ((swing - turn(c.angle.value)) * 90 - body.spin * 7) * h;
        c.angle.value += body.spin * h;
        continue;
      }
      body.vx += gx * GRAVITY * h;
      body.vy += gy * GRAVITY * h;
      const drag = 1 - h * 0.35;
      const speed = Math.hypot(body.vx, body.vy);
      const limit = speed > 2000 ? 2000 / speed : 1;
      body.vx *= drag * limit;
      body.vy *= drag * limit;
      c.x += body.vx * h;
      c.y += body.vy * h;
      body.touching -= h;

      for (const letter of body.past ? [] : solids) {
        const contact = letter.touch(c.x, c.y, r);
        if (contact) hit(c, contact.nx, contact.ny, Math.min(contact.depth, r * 0.5), letter);
      }
      if (c.x < r) hit(c, 1, 0, r - c.x);
      if (c.x > width - r) hit(c, -1, 0, c.x - width + r);
      if (c.y < TOP + r && gy < 0) hit(c, 0, 1, TOP + r - c.y);
      if (c.y > height - r) hit(c, 0, -1, c.y - height + r);

      // Once it stops rolling it finds its feet again.
      if (body.touching > 0 && Math.hypot(body.vx, body.vy) < 170) {
        const grip = Math.exp(-h * 2.2);
        body.vx *= grip;
        body.vy *= grip;
        const upright = Math.hypot(gx, gy) > 0.15 ? Math.atan2(gx, gy) : 0;
        body.spin += (turn(upright - c.angle.value) * 95 - body.spin * 10) * h;
      }
      c.angle.value += body.spin * h;
    }

    for (let i = 0; i < loose.length; i++)
      for (let j = i + 1; j < loose.length; j++) {
        const [a, b] = [loose[i], loose[j]];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const gap = Math.hypot(dx, dy) || 1;
        const overlap = (a.px + b.px) * BODY - gap;
        if (overlap <= 0) continue;
        const [nx, ny] = [dx / gap, dy / gap];
        const push = (b.loose.vx - a.loose.vx) * nx + (b.loose.vy - a.loose.vy) * ny;
        for (const [c, side] of [[a, -1], [b, 1]]) {
          if (c.loose.held) continue;
          c.x += (side * nx * overlap) / 2;
          c.y += (side * ny * overlap) / 2;
          if (push < 0) {
            c.loose.vx -= side * push * 0.65 * nx;
            c.loose.vy -= side * push * 0.65 * ny;
          }
        }
      }
  }

  for (const c of loose) {
    c.loose.age += dt;
    // Wedged between the letters while the phone is still tilted? Then it drops off the front.
    const slow = Math.hypot(c.loose.vx, c.loose.vy) < 130;
    c.loose.stuck = tipped && slow && !c.loose.held ? c.loose.stuck + dt : 0;
    if (c.loose.stuck > 0.22) c.loose.past = true;
    c.loose.calm = c.loose.touching > 0 && Math.hypot(c.loose.vx, c.loose.vy) < 60 ? c.loose.calm + dt : 0;
  }
}
