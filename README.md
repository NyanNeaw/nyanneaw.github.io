# Akkarawat — portfolio

Live at **https://nyanneaw.github.io/**

Two sites, one build:

| | |
|---|---|
| `/` | the portfolio — React 19, TypeScript, GSAP |
| `/projects/` | the gallery — vanilla ES modules and WebGL2, no framework |

## Running it

```bash
npm install
npm run dev      # http://localhost:5174
npm run build    # tsc -b, vite build, then prerender
```

## How it is put together

- **Two Vite entries, one `dist/`.** The gallery is not React and is not
  rewritten as React; Vite bundles it as a second HTML entry as it is.
- **Four real HTML files.** `prerender.mjs` renders each client route to a
  string with `react-dom/server` at build time, so `/about`, `/certificates`
  and `/contact` are files on disk rather than 404s on a static host, and
  view-source shows the page rather than an empty `<div id="root">`.
- **Deliberately few dependencies.** `gsap`, `react`, `react-dom` and nothing
  else at runtime. The glTF reader, the WebGL renderer, the audio graph and
  the router are all hand-written and live in `src/motion/`.
- **Shared across both entries:** `pause.css`, `sound.css`, `audio.ts`,
  `plushie.ts` and `gltf.ts`. The pause menu's *behaviour* exists twice
  (React and vanilla) because the two entries have different runtimes; its
  *appearance* exists once.

## Credits

[Hatsune Miku Plushie](https://skfb.ly/pxRGB) by
[revsworks](https://sketchfab.com/revsworks), licensed
[CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
