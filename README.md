# Sheeza Tariq — Portfolio

A poster-style portfolio built with plain HTML, CSS and JavaScript. No build step; the 3D uses [three.js](https://threejs.org) from a CDN.

Big bubbly lettering, inflated into glossy 3D balloons, does the talking, and three tiny furry animals live on it: a panda (calm), a bunny (dreamy) and a ginger cat (bold).
The current mood's animal follows the visitor's cursor, runs along the tops of the letters and jumps out of the screen now and then; in the joy mood all three follow.
With a mouse they can be stroked, picked up and thrown. On a phone, tilting it makes the text lean and the animals slide off; hold it level and they climb back.
Picking a mood, or tapping an animal, re-colours the site. The site is dark by default, with a light mode toggle in the header.

## Run it locally

The site uses ES modules, so it has to be served over http (opening `index.html` directly shows a blank page):

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173. Any static server works (`npx serve`, VS Code Live Server, …).

## Editing content

**All text lives in [`js/content.js`](js/content.js).** You shouldn't need to touch HTML to update the site.

| To…                     | Do this in `js/content.js`                                         |
| ----------------------- | ------------------------------------------------------------------ |
| Add a project           | Add an object to `projects.items` (optional `links`)               |
| Add a job               | Add an object to `experience.items`                                |
| Add a skill             | Add a string to the right `skills.groups[].items`                  |
| Emphasise words         | Wrap them in `*asterisks*` in fields marked "rich" → mood colour   |
| Replace the CV          | Drop the new PDF in `assets/` and update `person.cv.href`          |

Project titles are the artwork: they are set as full-width poster lettering automatically.

## Project structure

```
index.html              Page shell + meta tags + theme/mood boot script
assets/                 CV, favicon, images
css/
  main.css              Entry point — imports everything into cascade layers
  base/tokens.css       ★ Colours, moods, fonts, spacing — restyle the site from here
  base/reset.css
  base/global.css       Typography, layout primitives, section frame, a11y helpers
  components/           Header, buttons, tags, mood picker, poster lettering
  sections/             One file per page section
js/
  main.js               Renders the page, then starts the features
  content.js            ★ All copy and data
  sections/index.js     ★ Page outline — reorder/add/remove sections here
  sections/*.js         One module per section: content in, HTML out
  components/*.js       Reusable pieces (section frame, header, footer, tags, icons)
  features/*.js         Behaviour: theme, mood, nav, scroll reveal, poster lettering, phone tilt, copy email
  three/characters.js   ★ The three animals: shapes, coat colours, faces
  three/stage.js        Places and animates the characters on the page
  three/letters.js      Inflates the poster lettering into 3D balloons
  three/tumble.js       Falling, bouncing and piling up
  three/kit.js          Lighting, sculpting and fur
  lib/*.js              Tiny helpers (safe HTML templating, springs, storage)
```

### Adding a new section

1. Add its data to `js/content.js` with a `label` and `title` (the label puts it in the nav).
2. Create `js/sections/my-section.js` (copy `skills.js` as a starting point).
3. Register it in `js/sections/index.js` where it should appear.
4. Add `css/sections/my-section.css` and import it in `css/main.css`.

### Adding a mood

1. Add a palette under `[data-mood='…']` in `css/base/tokens.css` (a vivid colour, two readable accents, a light background).
2. Add `{ id, label }` to `moods` in `js/content.js`.
3. Optional: add an animal with the same id to `ANIMALS` in `js/three/characters.js`, to `CAST` in `js/three/stage.js`, and give it a letter in `PERCHES` in `js/sections/hero.js`.

## Deploy (GitHub Pages)

Push the folder to a repository, then go to **Settings → Pages → Deploy from a branch** and pick `main` / root.
It also works as-is on Netlify, Vercel or any static host.

## Accessibility & performance notes

- Semantic landmarks, skip link, visible focus, `aria-current` on the active nav link, `aria-pressed` on moods.
- Honours `prefers-reduced-motion`: the animals hold still and scroll animations are off.
- 3D loads after the text, only draws what's on screen, and lowers its resolution on slow devices.
- Without WebGL the page still works, with flat lettering and no animals.
- Phone tilt needs https; Apple makes iPhones ask first, so there the first tap anywhere brings up the question.
- Theme and mood are remembered per visitor (localStorage, safely wrapped).
