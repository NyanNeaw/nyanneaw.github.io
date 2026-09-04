/* ---------------------------------------------------------------------
   About.

   Vertical stack, not a split header: one message per section, headline
   over body. The timeline is a rail with the year as the anchor.

   THE SKILLS ARE A LIST AGAIN, AND THAT IS A REVERSAL.

   This file used to argue, in this comment, that eleven bulleted rows is a
   list nobody reads, and grouped them into three invented clusters instead.
   The real copy arrived as one flat list of ten under one heading, plus a
   separate paragraph about what gets made — so the clusters were three
   groupings I had made up to solve a problem the writing does not have.
   What is left is the two blocks that were actually written, and the list
   runs in two columns so ten items are five rows rather than ten.

   The rail rows and the two blocks sit on the hover field, at half
   strength. A block of text that leans as far as a photograph does reads
   as loose rather than as responsive, so most of the answer here is spent
   on brightness — the body copy comes up out of the dim as the cursor
   nears it, and the tick on the rail lights for the row you are reading.
   --------------------------------------------------------------------- */

import { useRef } from 'react';
import { Cut } from './Cut';
import { Plushie } from './Plushie';
import { useHoverField } from '../motion/useHoverField';
import { useReducedMotion } from '../motion/useReducedMotion';

const SKILLS = [
  'Programming',
  'AI & Machine Learning',
  'Robotics',
  'Embedded Systems',
  'Computer Vision',
  'Game Development',
  'Interactive Development',
  'UI / UX',
  'Video Editing',
  'Creative Technology',
];

/* A timeline entry is a list of blocks rather than one string, because the
   writing is not one shape: it runs prose, then a line of thought in quotes,
   then a run of short beats that only work stacked. Three block types cover
   all five entries and each one knows how to render itself. */
type Block =
  | { p: string }
  | { q: string }
  | { beats: string[] };

const TIMELINE: { year: string; title: string; body: Block[] }[] = [
  {
    year: '2020',
    title: 'COVID happened. I found Roblox.',
    body: [
      { p: 'COVID hit, school went weird, and suddenly I had a lot of time at home.' },
      {
        p: 'Then I found MihanoMikuru, a Roblox developer who mostly streams himself making and messing around with games. Watching him build things live made me think:',
      },
      { q: 'Wait… people can actually make this stuff themselves?' },
      { p: 'So I opened Scratch. That was probably the beginning of the problem.' },
    ],
  },
  {
    year: '2022',
    title: 'Scratch God',
    body: [
      { p: 'I went way too deep into Scratch.' },
      {
        beats: [
          'Loops? Easy.',
          'Variables? Easy.',
          'Custom blocks? Easy.',
          "Making something that probably should've taken 20 blocks with 700 blocks? Absolutely.",
        ],
      },
      {
        p: 'Scratch accidentally taught me how algorithms and logic actually work. Looking back, it was basically my first programming language.',
      },
      {
        p: 'I also started getting more into PC gaming, which gave me a lot more things to play — and eventually a lot more things to wonder how they worked.',
      },
    ],
  },
  {
    year: '2024',
    title: 'First Boss Fight',
    body: [
      { p: 'I joined my first actual computer competition. The challenge was simply to make a computer project. So naturally, I made a game.' },
      { p: 'I got 2nd place, and came surprisingly close to winning.' },
      { p: 'I guess all those years of messing around in Scratch finally decided to pay rent.' },
    ],
  },
  {
    year: '2025',
    title: 'Breaking Games For Science',
    body: [
      { p: 'I started playing around with indie games and modifying their save files just for fun. Then I started wondering:' },
      { q: 'Okay, but how does this actually work?' },
      {
        p: 'And suddenly I was learning about game files, data, systems, and modding instead of just playing the game.',
      },
      {
        p: 'Around the same time, I joined a technology program and discovered that computers apparently have languages other than Scratch. So I started learning C, robotics, electronics, and other hardware stuff.',
      },
      {
        p: 'This was also around the point where my projects started becoming noticeably more complicated than they needed to be.',
      },
    ],
  },
  {
    year: '2026',
    title: 'Everything Escalated',
    body: [
      { p: 'This is where things got stupid.' },
      {
        p: 'I started joining competitions, building bigger projects, working with AI, robotics, computer vision, and a bunch of hardware that probably didn’t need to be connected together.',
      },
      {
        p: 'I also discovered agentic AI, which was both extremely useful and probably a terrible influence on my coding habits.',
      },
      { p: 'These days, I’m basically a vibe coder with certificates. And honestly? It somehow works.' },
      { p: 'You can see the evidence in the Certificates tab.' },
    ],
  },
];

export function AboutSection() {
  const rootRef = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();

  useHoverField({
    rootRef,
    selector: '.cluster, .rail__row',
    strength: 0.5,
    reduced,
  });

  return (
    <section className="about" aria-labelledby="about-title" ref={rootRef}>
      <div className="about__head" data-reveal>
        <Cut className="sec__title" id="about-title" text="About" />
        <p className="about__story">I make stuff.</p>
        <p className="about__story">
          Sometimes it&rsquo;s a game. Sometimes it&rsquo;s a robot. Sometimes
          it&rsquo;s an AI model. Sometimes it&rsquo;s a website. And sometimes
          it&rsquo;s all of them duct-taped together because apparently making
          things normally is too boring.
        </p>
        <p className="about__story">
          I started with Scratch, accidentally developed an unhealthy obsession
          with making computers do things, and eventually wandered into
          programming, game development, robotics, AI, hardware, video editing,
          and whatever else looked interesting at the time.
        </p>
        <p className="about__story">
          I like building things, breaking things, figuring out why they broke,
          and then making them even more complicated.
        </p>
        <p className="about__story">So yeah, that&rsquo;s basically me.</p>
      </div>

      <div className="about__skills">
        <div className="cluster" data-reveal>
          <h2 className="cluster__name label">Skills</h2>
          <ul className="cluster__list cluster__list--two">
            {SKILLS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>

        <div className="cluster" data-reveal>
          <h2 className="cluster__name label">Making</h2>
          <p className="cluster__prose">
            Code. Games. Robots. AI. Cameras. Sensors. Arduino. Raspberry Pi.
            KidBright. C. A suspicious number of cables.
          </p>
          <p className="cluster__prose">
            Basically, if it can be programmed, connected, modified, animated,
            or made unnecessarily complicated, I&rsquo;m interested.
          </p>
        </div>
      </div>

      <Plushie />

      <ol className="rail" aria-label="Timeline">
        {TIMELINE.map(({ year, title, body }) => (
          <li className="rail__row" key={year} data-reveal data-parallax>
            <span className="rail__year label">{year}</span>
            <div className="rail__entry">
              <h3 className="rail__title">{title}</h3>
              {body.map((block, i) => {
                if ('q' in block) {
                  return (
                    <p className="rail__quote" key={i}>
                      {block.q}
                    </p>
                  );
                }
                if ('beats' in block) {
                  return (
                    <ul className="rail__beats" key={i}>
                      {block.beats.map((beat) => (
                        <li key={beat}>{beat}</li>
                      ))}
                    </ul>
                  );
                }
                return (
                  <p className="rail__body" key={i}>
                    {block.p}
                  </p>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
