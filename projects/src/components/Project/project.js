import { h } from '../../core/dom.js';
import { ordinal } from '../../data/projects.js';

/**
 * One project, rendered once for the lifetime of the page.
 *
 * The same element is used by both compositions: Featured prints the frame
 * at `--sc` of the rail module and hangs the caption beneath it, Full
 * withdraws the frame and lets the caption reflow as index type. The art
 * direction travels with the node as custom properties so CSS can do the
 * arranging in either mode without JS re-rendering anything.
 */
/**
 * A title, one character to a span.
 *
 * The index bends around the pointer, and type only bends convincingly if
 * the thing being moved is smaller than a word - a whole name sliding as
 * one block reads as a name dodging the cursor, not as a lens over a page.
 *
 * The text itself is untouched by this. Spaces stay bare text nodes rather
 * than becoming spans, so `textContent` is character for character what it
 * was, selection runs through the name normally, and the accessible name
 * that `aria-labelledby` computes off this element is unchanged.
 */
function lettered(title, id) {
  const el = h('span.project__title', { id });
  for (const ch of title) {
    el.append(ch === ' ' ? ch : h('span.ch', { text: ch }));
  }
  return el;
}

export function Project(project, i, copy = 0) {
  /* the id has to stay unique across the repeated copies, or aria-labelledby
     points at whichever one happened to be parsed first */
  const titleId = `p-${project.id}-${copy}-title`;

  const label = `${project.title} - ${project.category}, ${project.year}`;

  /* A piece can be a still or a moving image. Only the canonical copy
     fetches anything: the scene reads every texture from it, and the other
     two copies of the rail borrow that texture rather than loading a
     second and third of their own. */
  const canonical = copy === 1;

  const img = project.video
    ? h('video.project__img', {
        src: canonical ? project.video : null,
        poster: project.image,
        preload: canonical ? 'auto' : 'none',
        'aria-label': label,
        draggable: 'false',
      })
    : h('img.project__img', {
        src: project.image,
        alt: label,
        width: Math.round(1200 * project.ar),
        height: 1200,
        decoding: 'async',
        loading: canonical ? 'eager' : 'lazy',
        draggable: 'false',
      });

  if (project.video) {
    /* set as properties, not attributes - `muted` in particular has to be
       the property or the browser refuses to start it without a gesture */
    img.muted = true;
    img.loop = true;
    img.playsInline = true;
    img.autoplay = canonical;
    if (canonical) img.play().catch(() => {});
  }

  const article = h(
    'article.project',
    {
      'data-id': project.id,
      'data-index': i,
      'data-copy': copy,
      'data-face': project.face,
      class: project.accent ? 'project--accent' : null,
      '--ar': project.ar,
      '--sc': project.scale,
      '--dy': project.drift,
      '--lead': project.lead,
    },
    h(
      'a.project__link',
      {
        href: `#/project/${project.id}`,
        'aria-labelledby': titleId,
        /* Without this the browser starts its own link-drag the moment the
           pointer moves, which hands the gesture to the drag-and-drop
           machinery and makes the rail almost impossible to move by hand. */
        draggable: 'false',
      },
      h('span.project__frame', null, img),
      h(
        'span.project__caption',
        null,
        h(
          'span.project__head',
          null,
          h('span.project__ord.label', { text: ordinal(i) }),
          lettered(project.title, titleId)
        ),
        h(
          'span.project__meta.label',
          null,
          h('span.project__meta-category', { text: project.category }),
          h('span.project__meta-sep'),
          project.year
        )
      )
    )
  );

  // handy for later phases; costs nothing now
  article.media = img;
  article.project = project;

  return article;
}
