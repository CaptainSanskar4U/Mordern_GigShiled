<p align="center">
  <a href="https://modern-gigshield.vercel.app">
    <img src="./docs/gigshield-hero.svg" width="100%" alt="GigShield — From incident to organised case. Proof for every rupee." />
  </a>
</p>

<p align="center">
  <a href="https://modern-gigshield.vercel.app"><b>Live App</b></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#-10-second-judge-walkthrough"><b>10s Demo</b></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#-what-gigshield-does"><b>Capabilities</b></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#-architecture"><b>Architecture</b></a>
  &nbsp;&nbsp;·&nbsp;&nbsp;
  <a href="#-run-locally--verify"><b>Run Locally</b></a>
</p>

---

## The Problem

India's delivery and ride-share workers lose earnings and platform IDs every day to **opaque algorithmic deductions, unverified customer complaints, and silent policy changes** — while having only scattered screenshots and no structured legal record.

**GigShield** turns raw evidence into **one organised, cryptographically verifiable case file** in English, Hindi, or Marathi.

---

## ⚡ 10-Second Judge Walkthrough

1. Open **[modern-gigshield.vercel.app](https://modern-gigshield.vercel.app)** — interactive Three.js contour field + helmet shader transitions from `BLOCKED` to `HEARD.`
2. Click **`Build your appeal`** in the hero (or **`Login`** → **`Demo Login & Enter App`**).
3. You land straight on the **Dashboard (`/home`)** signed in as **Rohan Patil** (`judge-demo@gigshield.local`) with a pre-loaded Swiggy ID-hold & **`₹340.60`** payout shortfall case (`GS-DEMO-2026`).
4. Explore the **Case Workspace**, run the **Payout Auditor**, export an **Ed25519-sealed Dossier**, and verify it **without logging in** at **`/verify`**.

---

## 🛡️ What GigShield Does

| Module | Route | What It Delivers |
| :--- | :--- | :--- |
| **Multilingual Intake** | `/report` | Guided incident reporting in **EN / HI / MR** with urgent-danger detection and specialist routing. |
| **Deterministic Payout Auditor** | `/payout-auditor` | Parses CSV trip statements for exact paise-safe `₹` shortfalls (base pay, deductions, missing tiers). |
| **Encrypted Vault & RiderCam** | `/cases/:id` · `/ridercam` | AES-GCM encrypted evidence storage with canonical **SHA-256** manifests and memory-only media capture. |
| **Grounded Document Scanner** | `/scanner` | Hybrid **BM25 + semantic RAG** Q&A strictly grounded in uploaded PDFs/notices with chunk citations. |
| **Policy & Collective Radar** | `/policy-radar` · `/collective-radar` | Clause-level policy diffs plus **k ≥ 3** privacy-preserving regional anomaly detection. |
| **Ed25519 Dossier & Offline SOS** | `/verify` · `/sos` | Printable complaint PDFs + QR codes backed by an append-only transparency log, plus offline **112 SOS**. |

---

## 🏗️ Architecture

```mermaid
flowchart LR
    subgraph Client ["Browser (React 19 + Vite 8 + Tailwind v4)"]
        L["/ Landing Page\nThree.js Shaders · Rive · GSAP"] -->|"postMessage bridge"| A["App Router (App.tsx)"]
        A -->|"Demo Login / Auth"| D["/home Dashboard & Workspace"]
        A -->|"Public Routes"| P["/verify · /sos (Offline SW)"]
    end

    subgraph Server ["Express API (server.ts / Vercel api/index.mjs)"]
        R["REST API (/api/v1/*)\nAuth · Cases · Audits · RAG · Reports"]
        C["Crypto Trust Engine\nEd25519 · SHA-256 · Transparency Log"]
        S["Encrypted Store\nAES-GCM Blobs · Atomic Persistence"]
        R --> C
        R --> S
    end

    Client <-->|"HttpOnly Cookie + CSRF Guard"| Server
```

---

## 🔒 Security & Verification Highlights

- **Auth & CSRF:** `HttpOnly`, `SameSite` session cookies (`gs_session`), constant-time `scrypt` password hashing, and `X-Requested-With: GigShield` CSRF protection.
- **Row-Level Access Control:** Every `/api/v1/cases/*`, `/api/v1/documents/*`, `/api/v1/reports/*`, and `/api/v1/payout-audits/*` endpoint enforces `requireAuth` and owner checks.
- **Upload & XSS Hardening:** `isInlinePreviewSafe` blocks executable `SVG`/`HTML` inline previews; path-traversal guards lock storage to `STORAGE_BASE_DIR`; strict CSP headers with self-hosted `three.min.js`.
- **Tamper-Evident Proof:** Exported dossiers compute a canonical **SHA-256** manifest digest, sign it with **Ed25519**, and append it to an integrity-chained transparency log verifiable at `/verify`.

---

## 📂 Repository Layout

```text
Mordern_GigShiled/
├── README.md
├── docs/
│   └── gigshield-hero.svg          # Animated SVG hero banner
└── gigshield/                      # Full-Stack App (Vercel Root Directory)
    ├── api/index.mjs               # Bundled Node ESM Vercel Serverless Entrypoint
    ├── vercel.json                 # Vercel build, output & /api/* rewrite config
    ├── server.ts                   # Express app + Vite dev middleware
    ├── server/                     # Security, Crypto Trust, RAG/AI Adapters, Store
    ├── public/landing/             # Self-contained Three.js + Rive + GSAP landing page
    ├── public/sw.js                # Offline SOS Service Worker
    └── src/
        ├── App.tsx                 # Route-split SPA router
        ├── pages/public/           # LandingPage, VerifyDossierPage
        ├── pages/auth/             # EmailLoginPage
        └── pages/app/              # HomeHubPage, CaseWorkspace, PayoutAuditor, Scanner, etc.
```

---

## 🚀 Run Locally & Verify

```bash
cd gigshield

# 1. Install dependencies
npm install --legacy-peer-deps

# 2. Optional env setup (works out-of-the-box in local demo mode)
cp .env.example .env

# 3. Start full-stack dev server (http://localhost:3000)
npm run dev
```

```bash
npm run typecheck   # TypeScript check (tsc --noEmit)
npm test            # 40/40 unit tests across 8 suites (tsx --test)
npm run build       # Production Vite bundle (dist/)
```

---

<p align="center">
  <sub>Built for gig workers in India · Core worker protection stays free · <b>GigShield</b></sub>
</p>
