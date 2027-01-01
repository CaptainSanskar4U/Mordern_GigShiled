<p align="center">
  <a href="https://modern-gigshield.vercel.app">
    <img src="./docs/gigshield-justice.svg" width="100%" alt="GigShield — One complaint should not erase a livelihood" />
  </a>
</p>

<p align="center">
  <a href="https://modern-gigshield.vercel.app"><b>Live Site</b></a>
  &nbsp;&nbsp;/&nbsp;&nbsp;
  <a href="#try-the-live-demo"><b>Demo Walkthrough</b></a>
  &nbsp;&nbsp;/&nbsp;&nbsp;
  <a href="#from-incident-to-justice"><b>How It Works</b></a>
  &nbsp;&nbsp;/&nbsp;&nbsp;
  <a href="#security-and-verification"><b>Trust &amp; Security</b></a>
  &nbsp;&nbsp;/&nbsp;&nbsp;
  <a href="#run-locally"><b>Run Locally</b></a>
</p>

---

## Why GigShield Exists

A delivery rider or cab driver in India can lose their livelihood overnight to a single false customer complaint, an unannounced policy change, or a silent deduction — with no due process, no hearing, and no organised record.

**GigShield** is built to give gig workers **legal leverage and access to justice**. It turns scattered screenshots, voice notes, contracts, and trip logs into one **tamper-evident, court- and grievance-ready case file** in English, Hindi, or Marathi.

---

## Try the Live Demo

1. Open **[modern-gigshield.vercel.app](https://modern-gigshield.vercel.app)**.
2. Click **`Build your appeal`** in the hero (or **`Login`** in the top-right navbar -> **`Demo Login & Enter App`**).
3. You enter the **Dashboard (`/home`)** signed in as **Rohan Patil** (`judge-demo@gigshield.local`) with a pre-loaded Swiggy ID-hold & `₹340.60` dispute (`GS-DEMO-2026`).
4. Open the case workspace, run a payout audit, export an **Ed25519-signed grievance dossier**, and verify its integrity **without logging in** at **`/verify`**.

---

## From Incident to Justice

| Step | Route | What It Does |
| :--- | :--- | :--- |
| **1. Record Your Side** | `/report` | Guided incident intake in **English, Hindi, and Marathi**, with urgent-danger detection and specialist routing. |
| **2. Preserve Proof** | `/cases/:id` · `/ridercam` | AES-GCM encrypted evidence vault with canonical **SHA-256** manifests and in-memory RiderCam capture. |
| **3. Know Your Rights** | `/scanner` · `/policy-radar` | Hybrid BM25 + semantic RAG Q&amp;A grounded strictly in your contracts/notices with exact citations, plus clause-level platform policy diffs. |
| **4. Spot Collective Patterns** | `/collective-radar` | Privacy-preserving **k ≥ 3** regional anomaly detection so isolated workers can prove systemic issues. |
| **5. Audit Every Rupee** | `/payout-auditor` | Deterministic CSV trip math for underpaid base rates, excess deductions, and missing incentive tiers. |
| **6. File &amp; Verify** | `/report-generator` · `/verify` | Formal complaint letters and printable PDFs sealed with **Ed25519** signatures and an append-only transparency log verifiable without login. |
| **7. Emergency SOS** | `/sos` | Offline-first Service Worker precached `112` dialer and verified India emergency contacts. |

---

## Architecture

```text
Browser (React 19 + Vite 8 + Tailwind v4)
 ├── /                Three.js contour & helmet hero + Rive + GSAP (public/landing/)
 ├── /home            Authenticated Dashboard & Case Workspace
 ├── /verify          Public Ed25519 + SHA-256 dossier verifier (no login required)
 └── /sos             Offline-first Emergency SOS (Service Worker precached)
        │
        ▼  HttpOnly cookie + X-Requested-With CSRF guard
Express API (server.ts / Vercel serverless api/index.mjs)
 ├── /api/v1/auth/*           scrypt auth, session cookies, isolated Judge Demo
 ├── /api/v1/cases/*          Ownership-checked cases, AES-GCM encrypted evidence
 ├── /api/v1/documents/*      Hybrid BM25 + semantic RAG with chunk citations
 ├── /api/v1/policy-radar/*   Platform clause diffs & k>=3 collective radar
 └── /api/v1/trust/*          Ed25519 signing & append-only transparency log
```

---

## Security and Verification

- **Session & CSRF:** `HttpOnly`, `SameSite` session cookies (`gs_session`), constant-time `scrypt` password hashing, and `X-Requested-With: GigShield` CSRF checks on mutating endpoints.
- **Row-Level Ownership:** Every case, document, report, and payout audit endpoint enforces `requireAuth` and owner checks.
- **Upload & XSS Protection:** `isInlinePreviewSafe` blocks executable `SVG`/`HTML` previews; path-traversal checks lock storage inside `STORAGE_BASE_DIR`; strict CSP headers with self-hosted `three.min.js`.
- **Tamper-Evident Dossiers:** Exported dossiers compute a canonical **SHA-256** manifest digest, sign it with **Ed25519**, and chain it into an append-only transparency log.

---

## Run Locally

```bash
cd gigshield
npm install --legacy-peer-deps
cp .env.example .env   # optional — runs out-of-the-box in local demo mode
npm run dev            # starts http://localhost:3000
```

### Checks

```bash
npm run typecheck      # tsc --noEmit
npm test               # 40/40 unit tests across 8 suites
npm run build          # production Vite build (dist/)
```

---

## Repository Structure

| Path | Description |
| :--- | :--- |
| [`gigshield/`](./gigshield) | Full-stack GigShield web app (React 19 + Vite 8 + Express / Vercel serverless API). |
| [`docs/`](./docs) | Visual assets, SVGs, and documentation media. |
| [`landonorris-site/`](./landonorris-site) | Interactive landing site prototype. |
| [`recap_2026/`](./recap_2026) | Spider-Verse × Nolan 2.5D recap storyboard, audio synthesis, and compositor. |
| [`blender_2026_short/`](./blender_2026_short) | Blender 4.5.15 procedural 3D scene generator. |
| [`2026.md`](./2026.md) | Personal 2026 recap story brief. |

---

<p align="center">
  <sub>Core worker protection stays free · <b>GigShield</b></sub>
</p>
