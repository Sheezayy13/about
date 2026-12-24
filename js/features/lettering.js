/**
 * Poster lettering: sizes [data-poster] text so its longest line fills the width.
 *
 *   data-lines="2" data-lines-small="3"   how many lines to break the text into
 *   data-fit="height"                     also fit the space left on the screen (hero)
 *   data-perches='{"calm":3}'             put an animal's seat on the nth letter
 *
 * Letters rise in when first seen and dip a little when an animal lands on them.
 * With WebGL, js/three/letters.js then inflates them into 3D balloons.
 */
import { Spring } from '../lib/spring.js';

const small = window.matchMedia('(max-width: 47.99rem)');
const still = window.matchMedia('(prefers-reduced-motion: reduce)');
const SAMPLE = 200; // px, for measuring

/** Splits words over n lines so the longest line is as short as possible. */
function breakLines(words, n) {
  if (n <= 1 || words.length <= 1) return [words];
  let best = null;
  for (let i = 1; i < words.length; i++) {
    const lines = [words.slice(0, i), ...breakLines(words.slice(i), n - 1)];
    const longest = Math.max(...lines.map((line) => line.reduce((sum, word) => sum + word.text.length + 1, 0)));
    if (!best || longest < best.longest) best = { lines, longest };
  }
  return best.lines;
}

const span = (className, text = '') => Object.assign(document.createElement('span'), { className, textContent: text });

/** Distance from the top of a line to the top of a letter's ink, in em. */
function inkTop(node) {
  const style = getComputedStyle(node);
  const context = document.createElement('canvas').getContext('2d');
  context.font = `${style.fontWeight} ${SAMPLE}px ${style.fontFamily}`;
  const m = context.measureText(node.textContent);
  const leading = parseFloat(style.lineHeight) / parseFloat(style.fontSize);
  return leading / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 / SAMPLE - m.actualBoundingBoxAscent / SAMPLE;
}

class Poster {
  constructor(element) {
    this.element = element;
    this.words = [...element.childNodes].flatMap((node) =>
      node.textContent.split(/\s+/).filter(Boolean).map((text) => ({ text, strong: node.nodeName === 'EM' })),
    );
    this.perches = JSON.parse(element.dataset.perches ?? '{}');
    this.version = 0; // goes up whenever letters move, for the 3D twins in js/three/letters.js
    element.setAttribute('aria-label', element.textContent.trim().replace(/\s+/g, ' '));
    this.build();
  }

  build() {
    const { dataset } = this.element;
    const count = Number((small.matches && dataset.linesSmall) || dataset.lines || 1);
    const inner = span('poster');
    inner.setAttribute('aria-hidden', 'true');
    this.letters = [];
    this.lines = breakLines(this.words, count).map((words) => {
      const line = span('poster__line');
      words.forEach((word, i) => {
        if (i) line.append(' ');
        const node = span(word.strong ? 'poster__word is-strong' : 'poster__word');
        for (const char of word.text) {
          const letter = span('poster__letter', char);
          letter.style.setProperty('--i', this.letters.length);
          this.letters.push(letter);
          node.append(letter);
        }
        line.append(node);
      });
      inner.append(line);
      return line;
    });
    this.element.replaceChildren(inner);

    for (const [id, at] of Object.entries(this.perches)) {
      const letter = this.letters[at];
      const seat = span('poster__seat');
      seat.dataset.perch = id;
      seat.style.top = `${inkTop(letter)}em`;
      seat.press = (force) => press(letter, force);
      letter.append(seat);
    }
    this.fit();
  }

  fit() {
    const { element } = this;
    this.width = element.clientWidth;
    if (!this.width) return;
    const room = parseFloat(getComputedStyle(element).getPropertyValue('--room')) || 0.6;
    const tallest = element.dataset.fit === 'height' ? (window.innerHeight * room) / this.lines.length : Infinity;
    // The font draws slightly wider letters at smaller sizes, so measure again at each result.
    let size = SAMPLE;
    for (let pass = 0; pass < 3; pass++) {
      element.style.fontSize = `${size}px`;
      const longest = Math.max(...this.lines.map((line) => line.offsetWidth));
      size = Math.min(((this.width - 2) / longest) * size, tallest);
    }
    element.style.fontSize = `${size}px`;
    this.version += 1;
  }
}

/** A letter dips under an animal's weight and springs back. */
function press(letter, force) {
  if (still.matches || letter.dataset.pressed) return;
  letter.dataset.pressed = 'true';
  const dip = new Spring(0, 260, 13);
  dip.velocity = force * 0.8;
  let last = performance.now();
  const frame = (now) => {
    dip.step(Math.min(0.05, Math.max(0, now - last) / 1000));
    last = now;
    const settled = Math.abs(dip.value) < 0.0004 && Math.abs(dip.velocity) < 0.01;
    letter.style.translate = settled ? '' : `0 ${dip.value.toFixed(4)}em`;
    if (settled) delete letter.dataset.pressed;
    else requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export async function initLettering() {
  // Letters are measured, so give the font a moment. If it's late, fit again when it arrives.
  const font = document.fonts.load("400 100px 'Bagel Fat One'").catch(() => {});
  await Promise.race([font, new Promise((resolve) => setTimeout(resolve, 900))]);
  const posters = [...document.querySelectorAll('[data-poster]')].map((element) => new Poster(element));
  document.documentElement.classList.add('has-lettering');

  const rebuild = () => {
    posters.forEach((poster) => poster.build());
    document.dispatchEvent(new CustomEvent('seatschange'));
  };
  small.addEventListener('change', rebuild);
  if (!document.fonts.check("400 100px 'Bagel Fat One'")) font.then(rebuild);
  const observer = new ResizeObserver(() => posters.forEach((poster) => poster.element.clientWidth !== poster.width && poster.fit()));
  posters.forEach((poster) => observer.observe(poster.element));
  let height = window.innerHeight;
  window.addEventListener('resize', () => {
    // Phone address bars change the height a little while scrolling; ignore that.
    if (Math.abs(window.innerHeight - height) < 120) return;
    height = window.innerHeight;
    posters.forEach((poster) => poster.fit());
  });

  const seen = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-risen');
        seen.unobserve(entry.target);
      }),
    { rootMargin: '0px 0px -8% 0px' },
  );
  posters.forEach((poster) => seen.observe(poster.element));
  return posters;
}
