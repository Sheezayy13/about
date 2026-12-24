import { html } from '../lib/html.js';
import { section } from '../components/section.js';

export default {
  id: 'skills',
  key: 'skills',

  render(skills) {
    const body = html`
      <div class="skills">
        ${skills.groups.map(
          (group) => html`
            <div class="skill-group" data-ledge>
              <h3 class="skill-group__title">${group.title}</h3>
              <ul class="skill-group__items" role="list" data-reveal>
                ${group.featured ? html`<li class="is-featured">${group.featured}</li>` : ''}
                ${group.items.map((item) => html`<li>${item}</li>`)}
              </ul>
            </div>
          `,
        )}
      </div>
    `;

    return section({ id: this.id, title: skills.title, body });
  },
};
