/* ---------------------------------------------------------------------
   Cut — a title that arrives.

   Each word sits in its own box with the overflow clipped, and rises into
   it from below on a stagger. Per WORD rather than per line, because lines
   have to be measured and re-measured on every resize and words do not —
   the browser has already solved the line-breaking, and a word that wraps
   simply arrives on the line it wrapped to.

   Three details that are the whole difference between this and a fade:

   - The word travels 110%, not 100%. At exactly 100% the descenders clip
     against the box edge for a frame or two, which reads as a rendering
     fault rather than as a reveal.

   - The spaces live BETWEEN the boxes, not inside them. A space inside a
     box with clipped overflow is a space that can be clipped, and the title
     collapses to one long word at the worst possible moment.

   - Tracking opens from tight through a registered custom property, so the
     title settles into its own width rather than sliding in at full size.
     That is the part that reads as typography instead of as animation.

   The whole thing degrades to plain text. With reduced motion nothing runs
   and the words are simply where they belong — and because the rest state
   is written by GSAP rather than by CSS, a title is never hidden by a rule
   with nothing coming to reveal it.
   --------------------------------------------------------------------- */

import { Fragment, useEffect, useRef } from 'react';
import type { ElementType } from 'react';
import gsap from 'gsap';
import { useReducedMotion } from '../motion/useReducedMotion';

/** how long one word takes to arrive */
const RISE = 0.72;

/** and how far apart they start */
const STAGGER = 0.055;

/** how tight the tracking starts, in px */
const TRACK_FROM = -5;

type Props = {
  text: string;
  as?: ElementType;
  className?: string;
  id?: string;
  /** delay before the first word, in seconds */
  delay?: number;
};

export function Cut({ text, as: Tag = 'h1', className, id, delay = 0 }: Props) {
  const rootRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const root = rootRef.current;
    if (!root || reduced) return;

    const words = root.querySelectorAll<HTMLElement>('.cut__word');
    if (!words.length) return;

    const tl = gsap.timeline({ delay });

    tl.fromTo(
      words,
      { yPercent: 110, opacity: 0 },
      { yPercent: 0, opacity: 1, duration: RISE, ease: 'power3.out', stagger: STAGGER },
    );

    tl.fromTo(
      root,
      { '--cut-track': `${TRACK_FROM}px` },
      { '--cut-track': '0px', duration: RISE * 1.15, ease: 'power2.out' },
      0,
    );

    tl.set(words, { clearProps: 'transform,opacity' });
    tl.set(root, { clearProps: '--cut-track' });

    return () => {
      tl.kill();
      gsap.set(words, { clearProps: 'transform,opacity' });
      gsap.set(root, { clearProps: '--cut-track' });
    };
  }, [text, reduced, delay]);

  const words = text.split(' ');

  return (
    <Tag className={['cut', className].filter(Boolean).join(' ')} id={id} ref={rootRef}>
      {words.map((word, i) => (
        <Fragment key={`${word}-${i}`}>
          <span className="cut__box">
            <span className="cut__word">{word}</span>
          </span>
          {i < words.length - 1 ? ' ' : null}
        </Fragment>
      ))}
    </Tag>
  );
}
