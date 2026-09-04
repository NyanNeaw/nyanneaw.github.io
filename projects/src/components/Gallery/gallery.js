import { h } from '../../core/dom.js';
import { Project } from '../Project/project.js';
import { projects } from '../../data/projects.js';

/**
 * The gallery is built once. Switching between Featured and Full only
 * changes a class on the stage - the articles never move in the DOM, which
 * keeps their identity (and their layout transition) intact.
 *
 * PHASE 4 - THE LOOP
 *
 * Featured has no beginning any more. There is no opening plate and no
 * first piece: the rail runs forever in both directions, and a reader who
 * keeps scrolling comes back round to where they started without ever
 * meeting an edge.
 *
 * It is done with real DOM rather than by cheating the maths. The eight
 * pieces are laid out COPIES times in a row, and the scroll engine wraps
 * the reader back into the middle copy whenever they leave it - a jump of
 * exactly one set width, which is invisible because the content either side
 * of it is identical. The planes therefore never have to lie about where
 * their element is: every plane still follows a real rect, and every link
 * is still a real link at the position it appears to be.
 *
 * The middle copy is the canonical one. Full hides the other two, because
 * an index of eight pieces listed three times is not an index.
 */

const COPIES = 3;
export const CANONICAL = 1;

export function Gallery() {
  /* one set of eight, repeated - `items` is the canonical set that the
     index, the hover field and the cursor lens all speak to */
  const sets = [];
  for (let copy = 0; copy < COPIES; copy++) {
    sets.push(projects.map((project, i) => Project(project, i, copy)));
  }

  const items = sets[CANONICAL];
  const all = sets.flat();

  /* In Full the articles flow as inline text, so they need real break
     opportunities between them - a margin alone gives the line breaker
     nothing to work with and the whole index stays on one line. The middot
     between names is what makes the block read as a contents page rather
     than a stack of links; it is hidden again in Featured, where the inner
     is a flex row. The whitespace either side of it is the break
     opportunity, and flex containers drop whitespace-only children. */
  const flow = [];
  for (let copy = 0; copy < COPIES; copy++) {
    sets[copy].forEach((item, i) => {
      if (copy || i) {
        flow.push(' ');
        /* A separator at the head of a copy divides two copies rather than
           two names, so it belongs to neither and the index must never show
           it - as either copy's, it leaves a stray middot hanging off one
           end of the block. Marking it `seam` fails the copy test in CSS,
           which is exactly the intent. */
        flow.push(
          h('span.sep', {
            'aria-hidden': 'true',
            'data-copy': i === 0 ? 'seam' : copy,
            text: '·',
          })
        );
        flow.push(' ');
      }
      flow.push(item);
    });
  }

  const inner = h('div.rail__inner', null, flow);
  const rail = h(
    'div.rail',
    { tabindex: '0', role: 'group', 'aria-label': 'Project gallery' },
    inner
  );

  /* the ground the arc stands on - decoration, and the only thing in the
     stage that is not a project or a label */
  const floor = h('div.floor', { 'aria-hidden': 'true' });

  const stage = h('main.stage.stage--featured', { id: 'stage' }, floor, rail);

  return { stage, rail, inner, items, all, floor, copies: COPIES };
}
