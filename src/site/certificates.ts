/* Real records. Three, not six — the shape of the six placeholders stays
   in git history if a fourth ever needs slotting in, but three honest
   entries with dates, issuers and teammates beat six with three of them
   reading "Placeholder Institute".

   `verify` is the issuer's own verification page. None of these three has
   one — KKU's certificate carries a QR code but it was never captured, and
   the other two are a straight scan and a photographed certificate — so all
   three are `null` rather than a guessed URL.

   `gallery` IS THE STACK, THE WAY THE PROJECTS SITE HAS ONE.

   Over there each piece is one artwork re-cropped into several plates; here
   there is no single artwork to crop — a certificate, an award photo, a
   team photo are three different frames, not three views of one. So this
   is a plain list of extra images rather than a `{ ar, focus, zoom }`
   record: nothing here is a derived crop of `image`, each one is its own
   photo and gets shown at its own shape. `image` stays required and is
   always first, so a certificate with no gallery entries still opens to
   exactly what it did before this existed. */
export type Certificate = {
  id: string;
  title: string;
  issuer: string;
  year: string;
  category: 'Development' | 'Design' | 'Competition';
  image: string;
  /** further photos shown in the viewer below the certificate itself */
  gallery?: string[];
  note: string;
  verify: string | null;
};

export const CERTIFICATES: Certificate[] = [
  {
    id: 'c-kku',
    title: 'Prompt Engineering — Champion',
    issuer: 'College of Computing, Khon Kaen University',
    year: '2026',
    category: 'Competition',
    image: '/placeholder/cert-kku-prompt-eng.jpg',
    gallery: ['/certs/kku-award.jpg', '/certs/kku-team.jpg'],
    note: '1st place, Generative AI: Prompt Engineering, at the 4th Computing Fair — College of Computing, Khon Kaen University.',
    verify: null,
  },
  {
    id: 'c-ipst',
    title: 'IPST AI Inventor — 2nd Runner-up',
    issuer: 'IPST × NECTEC',
    year: '2026',
    category: 'Competition',
    image: '/placeholder/cert-ipst-ai-inventor.jpg',
    gallery: ['/certs/ipst-presentation.jpg', '/certs/ipst-team.jpg'],
    note: 'Whale Bin, an AI waste-sorting dashboard built on Gemini. 2nd runner-up with a team of five from Loei Pittayakhom School.',
    verify: null,
  },
  {
    id: 'c-coding-th',
    title: 'Coding Thailand 2026 — National Finalist',
    issuer: 'depa / Ministry of Digital Economy and Society',
    year: '2026',
    category: 'Competition',
    image: '/placeholder/cert-coding-thailand.jpg',
    gallery: ['/certs/coding-th-pitch.jpg', '/certs/coding-th-team.jpg'],
    note: 'Smart Waste Management Robot, team SB26 — advanced from the Central-Northeast regional round to the National Coding & AI Competition.',
    verify: null,
  },
];
