/* ---------------------------------------------------------------------
   Contact.

   Availability, the two direct routes, and a form. Labels sit above their
   inputs, helper text is in the markup whether or not it is needed, and
   errors render below the field they belong to. The form validates on
   submit rather than on every keystroke, because telling someone their
   email is wrong while they are still typing it is not help.

   There is no backend yet, so submit resolves locally and says so. The
   success and error states are real, not decorative.
   --------------------------------------------------------------------- */

import { useRef, useState } from 'react';
import { Cut } from './Cut';
import { useHoverField } from '../motion/useHoverField';
import { useReducedMotion } from '../motion/useReducedMotion';

type Errors = Partial<Record<'name' | 'email' | 'message', string>>;
type Status = 'idle' | 'sending' | 'sent' | 'failed';

export function ContactSection() {
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<Status>('idle');
  const rootRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();

  /* The direct routes out of the page answer the cursor. The form does
     not: a text field that leans while you are trying to click into it is
     a field that is harder to use than one that sits still. */
  useHoverField({
    rootRef,
    selector: '.contact__direct dd a',
    strength: 0.55,
    reduced,
  });

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const name = String(data.get('name') ?? '').trim();
    const email = String(data.get('email') ?? '').trim();
    const message = String(data.get('message') ?? '').trim();

    const next: Errors = {};
    if (!name) next.name = 'Tell me who you are.';
    if (!email) next.email = 'I need somewhere to reply.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = 'That address does not look right.';
    if (message.length < 10) next.message = 'A sentence or two, so I know what this is about.';

    setErrors(next);
    if (Object.keys(next).length) return;

    setStatus('sending');
    // TODO: point this at a real endpoint. Resolves locally for now.
    await new Promise((r) => setTimeout(r, 700));
    setStatus('sent');
  };

  return (
    <section className="contact" aria-labelledby="contact-title" ref={rootRef}>
      <div className="contact__aside" data-reveal>
        <Cut className="sec__title" id="contact-title" text="Contact" />

        <p className="contact__avail">
          Open to work and commissions for 2026.
        </p>

        <dl className="contact__direct">
          <dt className="label label--dim">Email</dt>
          <dd>
            <a href="mailto:hello@akkarawat.dev">hello@akkarawat.dev</a>
          </dd>
          <dt className="label label--dim">Elsewhere</dt>
          <dd className="contact__social">
            <a href="https://github.com" rel="noopener noreferrer">GitHub</a>
            <a href="https://www.linkedin.com" rel="noopener noreferrer">LinkedIn</a>
            <a href="https://www.instagram.com" rel="noopener noreferrer">Instagram</a>
          </dd>
        </dl>
      </div>

      <form className="form" onSubmit={submit} noValidate data-reveal>
        <div className="field">
          <label className="field__label label" htmlFor="f-name">Name</label>
          <input
            className="field__input"
            id="f-name"
            name="name"
            type="text"
            autoComplete="name"
            aria-describedby="f-name-help"
            aria-invalid={!!errors.name}
          />
          <p className="field__help" id="f-name-help">What should I call you.</p>
          {errors.name && <p className="field__error" role="alert">{errors.name}</p>}
        </div>

        <div className="field">
          <label className="field__label label" htmlFor="f-email">Email</label>
          <input
            className="field__input"
            id="f-email"
            name="email"
            type="email"
            autoComplete="email"
            aria-describedby="f-email-help"
            aria-invalid={!!errors.email}
          />
          <p className="field__help" id="f-email-help">Where the reply goes.</p>
          {errors.email && <p className="field__error" role="alert">{errors.email}</p>}
        </div>

        <div className="field">
          <label className="field__label label" htmlFor="f-message">Message</label>
          <textarea
            className="field__input field__input--area"
            id="f-message"
            name="message"
            rows={5}
            aria-describedby="f-message-help"
            aria-invalid={!!errors.message}
          />
          <p className="field__help" id="f-message-help">What you are working on.</p>
          {errors.message && <p className="field__error" role="alert">{errors.message}</p>}
        </div>

        <button
          type="submit"
          className="btn btn--primary label form__submit"
          data-magnetic
          disabled={status === 'sending' || status === 'sent'}
        >
          {status === 'sending' ? 'Sending' : status === 'sent' ? 'Sent' : 'Send'}
        </button>

        {status === 'sent' && (
          <p className="form__note" role="status">
            Got it. This form has no backend yet, so nothing actually left the page.
          </p>
        )}
        {status === 'failed' && (
          <p className="field__error" role="alert">
            That did not send. Email me directly instead.
          </p>
        )}
      </form>
    </section>
  );
}
