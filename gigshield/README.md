<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:12110F,55:FC420C,100:FF8500&height=190&section=header&text=GIGSHIELD&fontSize=64&fontColor=F4F2EC&fontAlignY=38&animation=fadeIn&desc=Proof%20for%20every%20rupee%20%E2%80%A2%20Worker%20Protection%20%26%20Evidence%20Vault&descSize=16&descAlignY=64&descColor=F4F2EC" width="100%" alt="GigShield Banner" />

[![Live App](https://img.shields.io/badge/LIVE-modern--gigshield.vercel.app-FC420C?style=for-the-badge&logo=vercel&logoColor=white)](https://modern-gigshield.vercel.app)
[![Tests](https://img.shields.io/badge/TESTS-40%2F40_PASSING-137A55?style=for-the-badge)](#-verify)

</div>

Full-stack **React 19 + Vite 8 + Express + TypeScript** application for GigShield. See the [root README](../README.md) for the full architecture and feature overview.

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
