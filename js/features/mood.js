import { STORAGE_KEYS, save } from '../lib/storage.js';

/**
 * Mood picker. Sets <html data-mood="…">, which swaps the pastel palette
 * defined in css/base/tokens.css, then announces a `moodchange` event.
 * The new colours spread out in a circle from wherever the visitor tapped.
 */

const root = document.documentElement;

export function initMood(moods) {
  const ids = moods.map((mood) => mood.id);
  if (!ids.includes(root.dataset.mood)) root.dataset.mood = ids[0];

  const options = [...document.querySelectorAll('[data-mood-option]')];

  const sync = () => {
    options.forEach((option) => {
      option.setAttribute('aria-pressed', String(option.dataset.moodOption === root.dataset.mood));
    });
  };

  const apply = (mood) => {
    root.dataset.mood = mood;
    save(STORAGE_KEYS.mood, mood);
    sync();
    document.dispatchEvent(new CustomEvent('moodchange', { detail: { mood } }));
  };

  const setMood = (mood, event) => {
    if (mood === root.dataset.mood || !ids.includes(mood)) return;

    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!document.startViewTransition || calm) return apply(mood);

    // Keyboard clicks have no position, so start from the middle of the button.
    const box = event?.target instanceof Element ? event.target.getBoundingClientRect() : null;
    const typed = event?.detail === 0 && box;
    const x = typed ? box.left + box.width / 2 : (event?.clientX ?? innerWidth / 2);
    const y = typed ? box.top + box.height / 2 : (event?.clientY ?? innerHeight / 2);
    root.style.setProperty('--splash-x', `${x}px`);
    root.style.setProperty('--splash-y', `${y}px`);
    root.style.setProperty('--splash-r', `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))}px`);
    root.classList.add('is-splashing');
    document
      .startViewTransition(() => apply(mood))
      .finished.catch(() => {}) // skipped, e.g. because the window was resized
      .finally(() => root.classList.remove('is-splashing'));
  };

  options.forEach((option) => option.addEventListener('click', (event) => setMood(option.dataset.moodOption, event)));

  sync();
  return setMood;
}
