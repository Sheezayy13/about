/**
 * Fade-up for elements marked [data-reveal] as they scroll into view.
 * Headings marked [data-words] pop in one word at a time.
 * Siblings are staggered slightly. Skipped entirely for reduced-motion users.
 */

const STAGGER_MS = 90;
const WORD_STAGGER_MS = 55;
const MAX_STAGGER_STEPS = 5;

/** Wraps each word in a span, keeping spaces and <em> tags as they are. */
function splitWords(heading) {
  let count = 0;
  const walk = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.ELEMENT_NODE) return walk(child);
      const parts = child.textContent.split(/(\s+)/).filter(Boolean);
      child.replaceWith(
        ...parts.map((part) => {
          if (!part.trim()) return part;
          const word = document.createElement('span');
          word.className = 'word';
          word.textContent = part;
          word.style.setProperty('--word-delay', `${count++ * WORD_STAGGER_MS}ms`);
          return word;
        }),
      );
    });
  };
  walk(heading);
}

export function initReveal() {
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion || !('IntersectionObserver' in window)) return;

  const headings = [...document.querySelectorAll('[data-words]')];
  headings.forEach(splitWords);
  const items = [...document.querySelectorAll('[data-reveal]')];
  document.documentElement.classList.add('has-reveal');

  items.forEach((el) => {
    const siblings = [...el.parentElement.children].filter((child) => child.hasAttribute('data-reveal'));
    const step = Math.min(siblings.indexOf(el), MAX_STAGGER_STEPS);
    el.style.setProperty('--reveal-delay', `${step * STAGGER_MS}ms`);
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );

  [...items, ...headings].forEach((el) => observer.observe(el));
}
