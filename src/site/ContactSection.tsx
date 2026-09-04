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

/* WHERE THE FORM ACTUALLY GOES.

   This site is static — GitHub Pages serves files and runs nothing — so a
   form needs somewhere off-site to post to. FormSubmit forwards a POST to an
   inbox and needs no account and no API key, which is the only reason it can
   be wired up here rather than left as a TODO with a note asking someone to
   go and sign up for something.

   TWO ENDPOINTS FOR ONE FORM, and the difference is what happens next:

     the `action` below is the plain one. It is a real form POST, so it works
     with JavaScript switched off entirely — the browser navigates, FormSubmit
     takes the mail, and `_next` brings the reader back here.

     `/ajax/` returns JSON instead of redirecting, which is what lets the page
     keep its own "Sent" state rather than throwing the reader at a third
     party's thank-you page. This is the path anyone with JS takes.

   THE FIRST MESSAGE EVER SENT DOES NOT ARRIVE. FormSubmit posts a
   confirmation link to the address the first time it sees it; until someone
   clicks that, nothing is forwarded. That is one email, once. */
const INBOX = 'lpk38127@loeipit.ac.th';
const POST_TO = `https://formsubmit.co/${INBOX}`;
const POST_TO_AJAX = `https://formsubmit.co/ajax/${INBOX}`;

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
    try {
      const res = await fetch(POST_TO_AJAX, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name,
          email,
          message,
          _subject: `Portfolio — ${name}`,
          /* FormSubmit's own captcha is an interstitial page, which would
             defeat the point of posting this in the background */
          _captcha: 'false',
          _template: 'table',
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setStatus('sent');
    } catch {
      /* Never silently swallowed: the copy under a failure names the direct
         address, so a message that cannot go through the form still has
         somewhere to go. */
      setStatus('failed');
    }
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
            <a href="mailto:lpk38127@loeipit.ac.th">lpk38127@loeipit.ac.th</a>
          </dd>
          <dt className="label label--dim">Elsewhere</dt>
          <dd className="contact__social">
            <a href="https://github.com" rel="noopener noreferrer">GitHub</a>
            <a href="https://www.linkedin.com" rel="noopener noreferrer">LinkedIn</a>
            <a href="https://www.instagram.com" rel="noopener noreferrer">Instagram</a>
          </dd>
        </dl>
      </div>

      <form
        className="form"
        action={POST_TO}
        method="POST"
        onSubmit={submit}
        noValidate
        data-reveal
      >
        {/* read only on the no-JS path — the AJAX call sends its own copies */}
        <input type="hidden" name="_subject" value="Portfolio — new message" />
        <input type="hidden" name="_captcha" value="false" />
        <input type="hidden" name="_template" value="table" />
        <input type="hidden" name="_next" value="https://nyanneaw.github.io/contact/" />
        {/* FormSubmit's honeypot: a bot fills every field it finds, a person
            never sees this one, and anything arriving with it filled is
            dropped before it is forwarded */}
        <input type="text" name="_honey" className="visually-hidden" tabIndex={-1} autoComplete="off" />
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
            Got it — that is on its way to my inbox. I will reply to the address
            you gave me.
          </p>
        )}
        {status === 'failed' && (
          <p className="field__error" role="alert">
            That did not send. Email me at {INBOX} instead.
          </p>
        )}
      </form>
    </section>
  );
}
