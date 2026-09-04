/* ---------------------------------------------------------------------
   The cursor cue — the gallery's trailing preview, at portfolio scale.

   In the Grand Finale's index the media is withdrawn and a card trails the
   cursor to give the artwork back on demand. Here the media is already on
   the wall, so the card carries the one thing the wall cannot say: that a
   tile opens, and into what.

   There is exactly one cue for the whole gallery. It is re-pointed rather
   than created and destroyed, so crossing six tiles in a second costs six
   text writes and no layout at all.

   Strictly decoration: aria-hidden, pointer-transparent, gated on a device
   with a real cursor and off under reduced motion. Every tile is a button
   that says what it is, and nothing here is reachable only by hovering.

   The lag is the point. A card pinned to the pointer is a tooltip; a card
   that arrives a moment later is a thing being carried.
   --------------------------------------------------------------------- */

import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { subscribe, damp } from '../motion/ticker';

/** keep the whole cue off the edge of the window */
const MARGIN = 16;

/** how far ahead of the cursor it sits, in px */
const LEAD = 26;

/** 77ms time constant — trailing, not detached */
const LAMBDA = 13;

type Props = {
  /** where pointer movement is listened for */
  rootRef: RefObject<HTMLElement | null>;
  /** the tiles that raise it. Each carries `data-cue` and `data-cue-meta`. */
  selector: string;
  active?: boolean;
  reduced: boolean;
};

export function CursorCue({ rootRef, selector, active = true, reduced }: Props) {
  const elRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const metaRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const el = elRef.current;
    if (!root || !el || !active || reduced) return;
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let placed = false;
    let shown: HTMLElement | null = null;
    let release: (() => void) | null = null;

    const wake = () => {
      if (!release) release = subscribe(frame);
    };

    /** keep it on screen whatever corner the cursor is in */
    const aim = (x: number, y: number) => {
      const w = el.offsetWidth || 150;
      const h = el.offsetHeight || 54;
      tx = Math.max(w / 2 + MARGIN, Math.min(window.innerWidth - w / 2 - MARGIN, x + LEAD));
      ty = Math.max(h / 2 + MARGIN, Math.min(window.innerHeight - h / 2 - MARGIN, y));
      if (!placed) {
        /* the first sighting lands with no travel, so it does not come
           flying in from wherever the last tile left it */
        placed = true;
        cx = tx;
        cy = ty;
      }
      wake();
    };

    function frame(dt: number) {
      cx = damp(cx, tx, LAMBDA, dt);
      cy = damp(cy, ty, LAMBDA, dt);
      el!.style.setProperty('--fx', cx.toFixed(1) + 'px');
      el!.style.setProperty('--fy', cy.toFixed(1) + 'px');

      if (Math.abs(cx - tx) < 0.1 && Math.abs(cy - ty) < 0.1 && release) {
        cx = tx;
        cy = ty;
        release();
        release = null;
      }
    }

    const hide = () => {
      shown = null;
      placed = false;
      el.classList.remove('is-shown');
    };

    const onMove = (e: PointerEvent) => {
      const tile = (e.target as Element | null)?.closest<HTMLElement>(selector) ?? null;

      if (!tile) {
        if (shown) hide();
        return;
      }

      if (tile !== shown) {
        shown = tile;
        if (labelRef.current) labelRef.current.textContent = tile.dataset.cue ?? 'Open';
        if (metaRef.current) metaRef.current.textContent = tile.dataset.cueMeta ?? '';
        el.classList.add('is-shown');
      }

      aim(e.clientX, e.clientY);
    };

    root.addEventListener('pointermove', onMove);
    root.addEventListener('pointerleave', hide);

    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', hide);
      release?.();
      release = null;
      hide();
    };
  }, [rootRef, selector, active, reduced]);

  if (reduced) return null;

  return (
    <div className="cue" ref={elRef} aria-hidden="true">
      <span className="cue__label label" ref={labelRef} />
      <span className="cue__meta label label--dim" ref={metaRef} />
    </div>
  );
}
