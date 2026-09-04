/* ---------------------------------------------------------------------
   Prerender — turn the four client routes into four real HTML files.

   THE PROBLEM THIS SOLVES

   `vite build` emits exactly two HTML files: the shell at `index.html` and
   the gallery at `projects/index.html`. `/about`, `/certificates` and
   `/contact` exist only as strings the router matches at runtime, so on any
   server without a rewrite rule they are 404s, and even where they are not,
   the file behind them is a shell containing `<div id="root"></div>` and
   nothing else.

   THE FIX IS TWO THINGS AND THEY ARE SEPARATE

   1. a real file at a real path, so a plain static server — Apache, nginx,
      XAMPP, Live Server, `python -m http.server`, GitHub Pages — finds
      something to serve without being configured to lie about it. That is
      the folder. `_redirects` stays for hosts that read it, and real files
      win over rewrites there anyway.

   2. real markup inside that file, so what is served before React runs is
      the page rather than an empty div. That is this render.

   HOW, WITHOUT A HEADLESS BROWSER

   By asking React to draw the app to a string, which needs no browser at
   all — `react-dom/server` is already here as part of `react-dom`. The app
   turned out to be almost SSR-clean already because every browser API it
   touches is inside an effect, and effects do not run during a string
   render. The single exception was `readRoute()` reading `window.location`
   during render; `assumeRoute()` in the router exists for this file to
   answer that question instead.

   WHAT THE OUTPUT IS AND IS NOT

   It is the correct page, statically. It is not hydrated: `main.tsx` mounts
   with `createRoot`, which clears the container and rebuilds it, so this
   markup is replaced rather than adopted the moment the bundle runs. That
   is deliberate — this app's first paint is an intro sequence with its own
   timing, and hydration would mean promising the server and the client
   agree about a great deal that they do not.
   --------------------------------------------------------------------- */

import { createServer } from 'vite';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** the client routes, and where each one's file goes */
const ROUTES = [
  { route: '/', file: 'index.html' },
  { route: '/about', file: 'about/index.html' },
  { route: '/certificates', file: 'certificates/index.html' },
  { route: '/contact', file: 'contact/index.html' },
];

const DIST = 'dist';

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { default: App } = await vite.ssrLoadModule('/src/App.tsx');
  const { assumeRoute } = await vite.ssrLoadModule('/src/router.ts');

  /* the built shell, with its hashed asset tags already in place */
  const shell = await readFile(join(DIST, 'index.html'), 'utf8');
  const mount = '<div id="root"></div>';
  if (!shell.includes(mount)) {
    throw new Error(`no ${mount} in the built shell — has index.html changed?`);
  }

  for (const { route, file } of ROUTES) {
    assumeRoute(route);
    const body = renderToStaticMarkup(React.createElement(App));
    const html = shell.replace(mount, `<div id="root">${body}</div>`);

    const out = join(DIST, file);
    await mkdir(dirname(out), { recursive: true });
    await writeFile(out, html, 'utf8');
    console.log(
      `  prerendered ${route.padEnd(14)} -> ${file.padEnd(24)} ${(body.length / 1024).toFixed(1)} KB of markup`,
    );
  }
} finally {
  await vite.close();
}
