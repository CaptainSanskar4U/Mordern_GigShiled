<div align="center">

<!-- Animated Wave Header -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:12110F,55:FC420C,100:FF8500&height=210&section=header&text=GIGSHIELD&fontSize=72&fontColor=F4F2EC&fontAlignY=38&animation=fadeIn&desc=From%20incident%20to%20organised%20case%20%E2%80%A2%20Proof%20for%20every%20rupee&descSize=18&descAlignY=62&descColor=F4F2EC" width="100%" alt="GigShield Banner" />

<!-- Animated Typing Tagline -->
<a href="https://modern-gigshield.vercel.app">
  <img src="https://readme-typing-svg.demolab.com?font=Archivo&weight=800&size=22&duration=2600&pause=900&color=FC420C&center=true&vCenter=true&width=760&lines=BLOCKED+%E2%86%92+HEARD.+Get+your+side+on+record.;Deterministic+%E2%82%B9+payout+shortfall+audits.;Ed25519+%2B+SHA-256+tamper-evident+grievance+dossiers.;Multilingual+EN+%C2%B7+HI+%C2%B7+MR+%2B+Offline+SOS+112." alt="GigShield Animated Tagline" />
</a>

<br />

[![Live Demo](https://img.shields.io/badge/LIVE_APP-modern--gigshield.vercel.app-FC420C?style=for-the-badge&logo=vercel&logoColor=white)](https://modern-gigshield.vercel.app)
[![Tests](https://img.shields.io/badge/UNIT_TESTS-40%2F40_PASSING-137A55?style=for-the-badge&logo=checkmarx&logoColor=white)](#-run-locally--verify)
[![Stack](https://img.shields.io/badge/STACK-React_19_%C2%B7_Vite_8_%C2%B7_Express-132A4A?style=for-the-badge&logo=typescript&logoColor=white)](#-architecture)
[![Crypto](https://img.shields.io/badge/TRUST-Ed25519_%2B_SHA--256-12110F?style=for-the-badge&logo=letsencrypt&logoColor=white)](#-security--cryptographic-trust)

</div>

---

## ⚡ 10-Second Judge Walkthrough

> **Live URL:** **https://modern-gigshield.vercel.app**

1. Open the **interactive Three.js + Rive landing page** (`/`) — watch the contour field transition from `BLOCKED` to `HEARD.`
2. Click **`Build your appeal`** in the hero (or **`Login`** in the top-right navbar → **`Demo Login & Enter App`**).
3. You land directly on the **Dashboard (`/home`)** signed in as **Rohan Patil** (`judge-demo@gigshield.local`) with a pre-loaded Swiggy ID-hold & **`₹340.60`** payout shortfall case (`GS-DEMO-2026`).
4. Inspect the **Case Workspace**, run the **Payout Auditor**, export an **Ed25519-signed Dossier**, and verify it without logging in at **`/verify`**.

---

## 🎯 Why GigShield Exists

India's platform delivery and ride-share workers lose earnings and IDs to **opaque algorithmic deductions, unverified customer complaints, and sudden policy shifts** — while lacking structured, admissible proof.

GigShield converts scattered screenshots, voice notes, and payout slips into **one cryptographically verifiable case file**:

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>🎙️ Guided Multilingual Intake (<code>/report</code>)</h3>
      <p>Step-by-step incident intake in <b>English, Hindi (हिन्दी), and Marathi (मराठी)</b> with automatic urgent-danger detection and specialist routing.</p>
    </td>
    <td width="50%" valign="top">
      <h3>₹ Deterministic Payout Auditor (<code>/payout-auditor</code>)</h3>
      <p>Parses CSV trip statements and computes exact paise-safe shortfalls — underpaid base pay, excess deductions, and missing incentive tiers.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>🔐 Encrypted Vault &amp; RiderCam (<code>/cases/:id</code>, <code>/ridercam</code>)</h3>
      <p>AES-GCM encrypted evidence storage with canonical <b>SHA-256</b> manifests and in-browser-memory video/audio capture.</p>
    </td>
    <td width="50%" valign="top">
      <h3>📄 Grounded Document Scanner (<code>/scanner</code>)</h3>
      <p>Hybrid <b>BM25 + semantic RAG</b> Q&amp;A strictly grounded in uploaded contracts, rate cards, and suspension notices with exact chunk citations.</p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h3>📡 Policy &amp; Collective Radar (<code>/policy-radar</code>, <code>/collective-radar</code>)</h3>
      <p>Clause-by-clause policy diffing across platforms plus <b>k ≥ 3</b> privacy-preserving anomaly detection for regional payout spikes.</p>
    </td>
    <td width="50%" valign="top">
      <h3>🛡️ Ed25519 Dossier &amp; Offline SOS (<code>/verify</code>, <code>/sos</code>)</h3>
      <p>Printable complaint PDFs with QR codes backed by an append-only <b>Ed25519 transparency log</b>, plus a Service-Worker-cached <b>112 SOS</b> hub.</p>
    </td>
  </tr>
</table>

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

## 🔒 Security & Cryptographic Trust

- **Session & CSRF Protection:** `HttpOnly`, `SameSite` session cookies (`gs_session`), `scrypt` constant-time password hashing, and `X-Requested-With: GigShield` CSRF guard on mutating requests.
- **Row-Level Isolation:** Every `/api/v1/cases/*`, `/api/v1/documents/*`, `/api/v1/reports/*`, and `/api/v1/payout-audits/*` endpoint enforces `requireAuth` and owner verification.
- **XSS & Upload Hardening:** `isInlinePreviewSafe` blocks executable `SVG`/`HTML` inline previews; path-traversal checks lock file reads/writes inside `STORAGE_BASE_DIR`; strict `Content-Security-Policy` headers with self-hosted `three.min.js`.
- **Tamper-Evident Proof:** Every exported dossier hashes its canonical evidence manifest with **SHA-256**, signs the digest with **Ed25519**, and chains it into an append-only transparency log verifiable at `/verify`.

---

## 📂 Repository Layout

```text
Mordern_GigShiled/
├── README.md
└── gigshield/                      # Production Full-Stack App (Vercel Root Directory)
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

# 2. Configure environment (optional — works out-of-the-box in local demo mode)
cp .env.example .env

# 3. Start full-stack dev server (http://localhost:3000)
npm run dev
```

### Verification Commands

```bash
npm run typecheck   # TypeScript check (tsc --noEmit)
npm test            # 40/40 unit tests across 8 suites (tsx --test)
npm run build       # Production Vite bundle (dist/)
```

---

<div align="center">
  <sub>Built for gig workers in India · Core worker protection stays free · <b>GigShield</b></sub>
</div>
