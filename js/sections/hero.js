import { html, rich } from '../lib/html.js';
import { icon } from '../components/icons.js';

/** Which letter of the name each animal sits on, counting from 0 without spaces. */
const PERCHES = JSON.stringify({ calm: 3, bold: 5, dreamy: 8 });

export default {
  id: 'top',
  key: 'hero',

  render(hero, { content }) {
    const { person, moods } = content;

    return html`
      <section class="hero" id="${this.id}" aria-labelledby="hero-title">
        <div class="container hero__inner">
          <p class="hero__top">
            <span class="hero__greeting">${hero.greeting}</span>
            <span class="hero__roles">${person.roles.map((role) => html`<span>${role}</span>`)}</span>
          </p>

          <h1 class="hero__name" id="hero-title" data-poster data-fit="height" data-lines="2" data-perches="${PERCHES}">${person.name}</h1>

          <div class="hero__below">
            <p class="hero__tagline">${rich(hero.tagline)}</p>

            <div class="hero__actions">
              <a class="button button--solid" href="${hero.primaryAction.href}">${hero.primaryAction.label} ${icon('arrowDown')}</a>
              <a class="button button--ghost" href="${person.cv.href}" download>${person.cv.label} ${icon('download')}</a>
            </div>

            <div class="hero__moods">
              <div class="mood-picker" role="group" aria-label="${hero.moodPrompt}" data-mood-picker>
                ${moods.map(
                  (mood) => html`
                    <button class="mood-picker__option" type="button" data-mood-option="${mood.id}" aria-pressed="false">${mood.label}</button>
                  `,
                )}
              </div>
              <p class="hero__caption">${hero.caption} <span data-tilt-hint hidden>${hero.tiltHint}</span></p>
              <button class="button button--ghost hero__tilt" type="button" data-tilt-button hidden>${hero.tiltButton}</button>
            </div>
          </div>
        </div>
      </section>
    `;
  },
};
