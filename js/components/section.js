import { html, rich } from '../lib/html.js';

/**
 * Shared frame for every content section: a hairline the mood's animal can sit
 * on, a large title, then the body. `poster` titles fill the full width.
 */
export function section({ id, title, body, className = '', companion = true, poster = null }) {
  const titleId = `${id}-title`;

  return html`
    <section class="section ${className}" id="${id}" aria-labelledby="${titleId}">
      <div class="container">
        <div class="section__frame">
          ${companion ? html`<span class="section__companion" data-companion aria-hidden="true"></span>` : ''}
          ${poster
            ? html`<h2 class="section__poster" id="${titleId}" data-poster data-lines="${poster[0]}" data-lines-small="${poster[1]}">${rich(title)}</h2>`
            : html`<h2 class="section__title" id="${titleId}" data-words>${rich(title)}</h2>`}
          ${body}
        </div>
      </div>
    </section>
  `;
}
