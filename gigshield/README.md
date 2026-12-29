<p align="center">
  <a href="https://modern-gigshield.vercel.app">
    <img src="../docs/gigshield-hero.svg" width="100%" alt="GigShield — From incident to organised case. Proof for every rupee." />
  </a>
</p>

Full-stack **React 19 + Vite 8 + Express + TypeScript** application for GigShield. See the [root README](../README.md) for the full architecture, security model, and feature overview.

## Run Locally

```bash
npm install --legacy-peer-deps
npm run dev
```

Open `http://localhost:3000` (landing page) → click **Build your appeal** (or **Login** → **Demo Login & Enter App**) to enter the Dashboard (`/home`).

## Verify

```bash
npm run typecheck   # tsc --noEmit
npm test            # 40 unit tests across 8 suites
npm run build       # Production build to dist/
```
