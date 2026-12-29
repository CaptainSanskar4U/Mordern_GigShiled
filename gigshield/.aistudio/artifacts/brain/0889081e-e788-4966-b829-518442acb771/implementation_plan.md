# GigShield Simplicity & Clarity Upgrade Plan

Transform GigShield from a dense power-user toolset into an effortless, warm, everyday workspace that a tired delivery rider understands in 3 seconds—while preserving 100% of our cryptographic proofs, AI capabilities, and judge-impressing depth one click away behind clean "Show Technical Proof" toggles.

## User Review & Critical Decisions

> [!IMPORTANT]
> All three UX direction choices below were confirmed directly by you and govern every screen in this upgrade.

- **Confirmed Decision 1 — Calm Home Hub Landing Page**: After signing in, users land on a spacious **Home** hub offering 3 unmistakable primary actions (*Report an issue*, *Check my payout*, *My open cases*) plus a quiet summary of any urgent appeal deadline or matching platform alert.
- **Confirmed Decision 2 — Simplified Navigation + `More Tools` Drawer**: The sidebar drops from 9 visible links down to **4 obvious everyday items** (*Home*, *Report an Issue*, *My Cases*, *Check Payout*) plus **Emergency SOS**, while the remaining specialized capabilities (*Policy Alerts*, *Worker Patterns*, *Document Q&A*, *Write a Letter*, *Evidence Camera*, *Verify a File*) live neatly inside a collapsible **`More Tools`** group (auto-expanded when any nested tool is active).
- **Confirmed Decision 3 — Plain English First + Toggleable `Technical Proof`**: Every intimidating label (*Ed25519*, *SHA-256*, *SPKI PEM*, *k-Anonymity*, *Append-Only Transparency Log*, *Scheduled Cycle*, *Hybrid RAG*) is replaced on the default view with reassuring everyday English (*"Locked & untampered"*, *"Privacy protected"*, *"Auto-checking active"*, *"Ask questions about your document"*). A single clean **`Show Technical Proof`** / **`Advanced Controls`** toggle reveals every raw key, hash chain, proof bundle, and tamper simulator for judges on demand.

---

## 1. Overview & Core Concept

- **What It Does**: Keeps every working backend feature, cryptographic check, voice flow, and payout calculation intact, but reorganizes the interface around *human intent* instead of *internal engineering modules*.
- **Target Audience / Persona**:
  - **Gig workers** (often on mobile, stressed after an unfair deduction or ID block, switching between English, Hindi, and Marathi) who need immediate, plain-language clarity.
  - **Hackathon judges** who scan the app in under 30 seconds, love how approachable it feels, and can immediately expand *Technical Proof* to verify Ed25519 signatures, chain integrity, and k-anonymity math.
- **Key Value**: Removes the "slightly complex" first impression so both usability and polish match the existing engineering depth—pushing the overall experience past 9+/10 without deleting a single capability.

---

## 2. User Experience & Visual Design

### Key User Flows

```text
Sign In (or Try Judge Demo)
   │
   ▼
┌──────────────────────────────────────────────────────┐
│  HOME HUB  ("How can we help today?")                │
│                                                      │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐  │
│  │  1. Report   │ │  2. Check    │ │  3. My Open  │  │
│  │   an Issue   │ │   My Payout  │ │    Cases     │  │
│  │ Speak or type│ │ Find missing │ │ Track status │  │
│  │  in HI/MR/EN │ │ money in ₹   │ │ & deadlines  │  │
│  └──────────────┘ └──────────────┘ └──────────────┘  │
│                                                      │
│  Quiet Active Notice (only if a case/alert matches)  │
│  Quick links strip: Write a Letter · Verify · Camera │
└──────────────────────────────────────────────────────┘
```

1. **Everyday Worker Path (Zero Jargon)**:
   - Opens **Home** → taps **Report an Issue** → sees a calm *"Speak or type what happened"* hero choice at the top without wall-of-text tips.
   - Opens **Check My Payout** → sees total missing rupees in large tabular text and a single clear *"Create Complaint Letter"* button.
   - Opens **Verify a File** → sees a calm green *"This document is genuine and untouched"* card (or red *"This file was changed"*) with zero hex walls by default.
   - Opens **Worker Patterns** (Collective Radar) → reads simple cards like *"11 Swiggy riders in Pune reported missing pay this week"* with a plain-English *"Why your identity stays private"* note.
2. **Judge Deep-Dive Path (1 Click Away)**:
   - On **Verify a File**, taps **`Show Technical Proof`** → reveals the full Ed25519 signature, Key ID, SPKI Public Key, Proof Bundle download, **Simulate Tamper** button, and **Append-Only Transparency Log** with **Break Chain Test**.
   - On **Policy Alerts** (Policy Radar), taps **`Auto-Check Settings & Compare Demo`** → reveals the background scheduler interval selector, run-now button, cycle history linked to Transparency Log `#idx`, and **Simulate Policy Shift Compare**.
   - On **Worker Patterns** (Collective Radar), toggles **`Show Methodology & Filter`** → reveals the k-anonymity filter counts, live vs. benchmark provenance toggle, and weekly breakdown tables.

### Plain-Language Label Dictionary (Applied Across EN / HI / MR)

| Current Technical Label | New Everyday Label | Revealed Inside Toggle |
|---|---|---|
| `ReportChat` / Incident Details Form | **Report an Issue** | Step checklist stays concise & collapsible |
| `Payout Auditor` | **Check Payout** | Deterministic shortfall formula note |
| `Document Scanner` (Hybrid RAG) | **Document Q&A** | Page/section retrieval & embedding details |
| `Policy Radar` / Autonomous Watcher | **Policy Alerts** | Auto-check schedule, Cycle History & Demo Shift |
| `Collective Radar` (k ≥ 3) | **Worker Patterns** | `k ≥ 3` suppression count & Live vs Benchmark toggle |
| `Report Generator` | **Write a Letter** | — |
| `RiderCam` | **Evidence Camera** | AES-256 local encryption details |
| `Verify Dossier` (Ed25519 / SHA-256) | **Check a File** | Full Ed25519 signature, PEM key, Proof Bundle & Hash Chain |

### Visual Identity & Theme

- **Aesthetic Direction**: Calm, reassuring, civic utility — generous whitespace, single-elevation cards, zero clutter, zero jargon shouting.
- **Color Palette (Preserved GigShield Tokens)**: Warm neutral canvas (`--surface: #F7F5F0` / dark `#0B1220`), crisp white cards (`--card: #FFFFFF` / dark `#141D2E`), deep trustworthy navy (`--navy: #132A4A`), single focused amber CTA (`--amber: #F2A93B`), emerald verification (`--verified: #137A55`), and crimson strictly for Emergency SOS and tamper warnings (`--sos: #C8102E`).
- **Typography & Hierarchy**: Existing `Anek Latin / Anek Devanagari` display headings, `Mukta` readable body text (tuned for Hindi/Marathi legibility), and `IBM Plex Mono` tabular numerals strictly reserved for ₹ figures, case IDs, and expanded technical proofs.
- **Component Styling & Restraint**: 1px hairline borders instead of heavy shadows or nested boxes; zero pulsing decorative dots; zero static pill sandwiches; crisp single-line sidebar items; responsive stacking verified at `390px` mobile and `1440px` desktop.
- **Interactive Feedback & Motion**: Smooth `≤ 200ms` disclosure transitions for `More Tools` and `Show Technical Proof` toggles, clear loading skeletons, calm inline error messages, and instant toast confirmations.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Progressive Disclosure Instead of Removing Features**
  - *Chosen Approach*: Keep every Ed25519 proof, transparency log check, policy scheduler, and k-anonymity breakdown live and functional, hidden cleanly behind collapsible toggles by default.
  - *Why*: Everyday users see peace of mind and clarity immediately, while judges lose zero technical depth during Q&A.
  - *Alternatives Considered*: Separate "Simple Mode / Judge Mode" switch (passed over because two divergent UIs confuse users and risk hiding the best engineering completely unless someone flips a global switch).
- **Decision 2 — Calm Home Hub Over Immediate Multi-Section Form**
  - *Chosen Approach*: Route authenticated sign-in to the new Home hub with 3 large action cards, keeping the existing guided report flow untouched at its dedicated route.
  - *Why*: Eliminates the intimidating "3-section form wall" on first login while keeping Judge Demo Sandbox landing smoothly on the pre-loaded Swiggy case or Home hub.
  - *Alternatives Considered*: Landing on My Cases list (passed over because first-time workers with zero cases see an empty list instead of immediate guidance).
- **Decision 3 — Collapsible `More Tools` Sidebar Group**
  - *Chosen Approach*: Promote the 4 core actions (*Home*, *Report an Issue*, *My Cases*, *Check Payout*) plus *Emergency SOS* to top level; tuck the remaining 6 tools inside an accordion labeled **`More Tools`**.
  - *Why*: Cuts immediate visual scanning load by more than half on desktop and mobile while keeping every tool 1–2 clicks away.
- **Decision 4 — Zero Backend/Data Breaking Changes**
  - *Chosen Approach*: Keep all existing APIs, atomic local storage, Ed25519 key persistence, and 40 unit tests untouched (adding lightweight UI helper/i18n coverage only).
  - *Why*: Zero regression risk to verified security and integrity features.

---

## 4. Technical Architecture & Data Strategy

```text
Existing Backend & Security Layer (UNCHANGED)
  ├─ Atomic Local Persistence + Persistent Ed25519 Keys
  ├─ Transparency Log, Payout Math, Voice Transcribe, k>=3 Radar
  └─ Policy Watcher Scheduler & Live Diff Endpoints
          │
          ▼
Shared Plain-Language Dictionary (EN / HI / MR)
  └─ Maps everyday human copy + optional technical proof labels
          │
          ▼
Simplified Navigation Shell
  ├─ Primary: Home · Report an Issue · My Cases · Check Payout
  ├─ Collapsible: More Tools (Alerts, Patterns, Doc Q&A, Letters, Camera, Check a File)
  └─ Always visible: Emergency SOS (112)
          │
          ▼
Progressive-Disclosure Views
  ├─ New Home Hub (3 big actions + quiet contextual notice)
  ├─ Report an Issue (clean voice-first card + concise form)
  ├─ Check a File (Plain verdict default ──► [Show Technical Proof])
  ├─ Worker Patterns (Plain spike cards default ──► [Details & Privacy Math])
  ├─ Policy Alerts (Plain alert brief default ──► [Auto-Check & Demo Compare])
  └─ Export Dossier Modal (Clean receipt seal ──► [Show Digital Signature])
```

- **State & Persistence**: `More Tools` expansion state persists quietly in `localStorage` (and automatically opens whenever the current route belongs to a nested tool so users never feel lost). Default `Technical Proof` disclosure starts **collapsed** on normal visits for a calm first impression, and smoothly toggles open with full interactive controls.
- **Interactive Handlers & Edge Cases**:
  - Home Hub loads case count, latest active case deadline, and matching platform alerts in parallel with clean loading skeletons and silent fallback if an auxiliary feed is slow.
  - All existing deep links (such as `/verify?dossier=DOS-DEMO-2026` from QR codes and `/cases/case-judge-swiggy` from Judge Demo Sandbox) continue working directly with zero broken URLs.
  - Mobile bottom bar stays at 4 compact tabs (*Home*, *Report*, *Cases*, *Tools* sheet) with zero horizontal overflow at `390px`.
  - Voice intake card keeps full live recording, file upload fallback, detected language readout, and error recovery while tightening copy so it feels effortless rather than technical.
- **Verification Plan**: After implementation, run all automated unit tests, TypeScript check, production build, and real-browser desktop (`1440×900`) and mobile (`390×844`) Playwright inspections confirming zero overlap, zero horizontal overflow, clean plain-language defaults, and working `Show Technical Proof` toggles across every upgraded screen.
