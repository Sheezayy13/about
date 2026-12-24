import { html } from '../lib/html.js';
import { section } from '../components/section.js';
import { tagList } from '../components/tag-list.js';
import { icon } from '../components/icons.js';

function links(project) {
  if (!project.links?.length) return '';

  return html`
    <p class="project__links">
      ${project.links.map(
        (link) => html`
          <a class="text-link" href="${link.href}" target="_blank" rel="noopener noreferrer">
            ${link.label} ${icon('arrowUpRight')}
          </a>
        `,
      )}
    </p>
  `;
}

/** The title is the picture: full-width poster lettering (js/features/lettering.js). */
export default {
  id: 'work',
  key: 'projects',

  render(projects) {
    const body = html`
      <ul class="projects" role="list">
        ${projects.items.map(
          (project) => html`
            <li class="project" data-ledge>
              <article aria-labelledby="project-${project.id}">
                <h3 class="project__title" id="project-${project.id}" data-poster data-lines="2" data-lines-small="3">${project.title}</h3>
                <div class="project__body" data-reveal>
                  <p class="project__summary">${project.summary}</p>
                  <div class="project__more">${tagList(project.tags)} ${links(project)}</div>
                </div>
              </article>
            </li>
          `,
        )}
      </ul>
    `;

    return section({ id: this.id, title: projects.title, body });
  },
};
