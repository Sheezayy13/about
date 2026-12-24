import { html } from '../lib/html.js';
import { section } from '../components/section.js';

export default {
  id: 'about',
  key: 'about',

  render(about) {
    const body = html`
      <div class="about__text" data-reveal>
        ${about.paragraphs.map((text) => html`<p>${text}</p>`)}
      </div>

      <ul class="sides" role="list">
        ${about.sides.map(
          (side) => html`
            <li class="side" data-ledge>
              <h3 class="side__title">${side.title}</h3>
              <p class="side__text" data-reveal>${side.text}</p>
            </li>
          `,
        )}
      </ul>

      <dl class="facts" data-ledge>
        ${about.facts.map(
          (fact) => html`
            <div class="fact" data-reveal>
              <dt class="fact__label">${fact.label}</dt>
              <dd class="fact__value">${fact.value}</dd>
            </div>
          `,
        )}
      </dl>
    `;

    return section({ id: this.id, title: about.title, body });
  },
};
