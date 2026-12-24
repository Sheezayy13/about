import { STORAGE_KEYS, save } from '../lib/storage.js';

/**
 * Light/dark theme.
 * The inline boot script in index.html sets data-theme before first paint (no flash).
 * The site is dark by default; a stored value means the visitor chose explicitly.
 */

const root = document.documentElement;

export const getTheme = () => root.dataset.theme;

function applyTheme(theme) {
  root.dataset.theme = theme;
  document.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }));
}

export function initTheme() {
  const button = document.querySelector('[data-theme-toggle]');
  const meta = document.querySelector('meta[name="theme-color"]');

  const sync = () => {
    const isDark = getTheme() === 'dark';
    button?.setAttribute('aria-label', isDark ? 'Switch to light mode' : 'Switch to dark mode');
    meta?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
  };

  button?.addEventListener('click', () => {
    const next = getTheme() === 'dark' ? 'light' : 'dark';
    save(STORAGE_KEYS.theme, next);
    applyTheme(next);
    sync();
  });

  document.addEventListener('moodchange', sync);

  sync();
}

