# Lando Norris — High-Fidelity Website Recreation

Pixel-perfect recreation of **https://landonorris.com** (homepage).

## What's inside

This folder is a complete, self-contained static website — no build step, no
dependencies, no network required at runtime. Everything the page needs is
included locally:

```
landonorris-site/
├── index.html          # Complete page (all sections, markup, structure)
├── README.md
└── assets/
    ├── css/styles.css       # Full original stylesheet (design tokens, layout, responsive)
    ├── js/                  # Original OFF+BRAND engine, Rive runtime, WebGL scene, Webflow scripts
    ├── rive/                # All original Rive animation files (.riv)
    ├── img/                 # All images, SVG masks, fonts (Brier + Mona Sans)
    └── gl/                  # WebGL hero scene assets (GLB models, HDRIs, textures, font atlases)
```

## How to run

Serve the folder with any static HTTP server, for example:

```bash
cd landonorris-site
python3 -m http.server 8000
# open http://localhost:8000
```

(The page must be served over HTTP — do not open `index.html` directly with
`file://`, because the WebGL/Rive engine and font loading need an HTTP origin.)

## Fidelity notes

- Original engine, CSS, Rive animations, and WebGL assets are used verbatim —
  no animations or effects were simplified or replaced.
- Verified against the live original at desktop (1440×900), tablet (834×1112),
  and mobile (390×844): geometry, document heights, and static-section pixels
  match; zero console errors and zero failed requests.
