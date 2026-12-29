# GigShield — Implementation Progress (`PROGRESS.md`)

## Section 18: Pre-build Deliverables
- [x] `DECISIONS.md` — architectural decisions, runtime mapping, local-dev adapter choices
- [x] `PROGRESS.md` — phase-by-phase checklist mapping Sections 13 and 14
- [x] `.env.example` & `docker-compose.yml` — safe local defaults (PostgreSQL + pgvector, optional Redis/MinIO)
- [x] `prisma/schema.prisma` — complete 26-table data model from PRD Section 9
- [x] `src/lib/validators/` — shared Zod schemas for API inputs, AI outputs, case-file sections
- [x] `src/styles/tokens.css` & `public/brand/` — colour/type/motion tokens + full colour/mono/reversed SVG marks + PWA icons

## Phase 1: Foundations, Tokens, Auth & Adapters
- [x] Light/Dark theme tokens with Tailwind v4 `@custom-variant dark`
- [x] Motion mode system (Full / Reduced / Lite + `prefers-reduced-motion` + `Save-Data`)
- [x] Core UI components (Button, Input, Modal, BottomSheet, StatusChip, CertaintyLabel, SourceCitation, ConsentPanel, Empty/Error/Offline states)
- [x] Express `/api/v1/*` backend with zero-cost adapters (`MOCK` OTP, `LOCAL` encrypted storage, `MEMORY` queue, `MOCK`/`GEMINI` AI)
- [x] Unit tests for validators, state transitions, citation verification, and row-level auth

## Phase 2: False-Complaint Journey End-to-End (English)
- [x] Typed & Voice report (`/app/report`) with live mic level waveform & "Is this right?" confirmation
- [x] Case Workspace (`/app/cases/:id`) with Overview, Timeline, Evidence, Case File, Appeal, History tabs
- [x] Evidence Vault with SHA-256 checksum, checklist (Have/Missing/Cannot get), grid/timeline views, redaction copy, delete confirm
- [x] 16-section Case File with certainty labels, source citations, inline edit with version history, printable PDF export
- [x] Appeal approval flow where any edit invalidates prior approval; guided worker-confirmed submission checklist

## Phase 3: Hindi & Marathi, Offline Queue, SOS, Assault Journey
- [x] Language switcher (`English`, `हिन्दी`, `मराठी`) across public website and worker app (labelled for human review)
- [x] Offline queue persisted in `localStorage`/IndexedDB with visible sync states
- [x] Instant zero-animation `/app/sos` working signed out and offline (Call 112, 1.5s hold / confirm SMS trusted contacts, location sharing with accuracy, record note, safety steps, maps link)
- [x] Assault journey tab in `/how-it-works` and urgent safety rule detection inside `/app/report`

## Phase 4: Full Public Website & Motion Choreography
- [x] Home (`/`) with intro shield draw inside header, hero fragment assembly, problem strip, 5-scene "One bad day" pinned story (400vh desktop, stacked mobile), feature grid with hover/view SVG animations & flag-driven availability chips, interactive consent demo, honest limits, pausable language showcase, final call
- [x] `/how-it-works`, `/features` (interactive browser demos), `/ridercam`, `/policy-radar`, `/safety`, `/partners`, `/about`, `/help`, `/contact`, `/privacy`, `/terms`, `/disclaimer`, `/community-rules`, `404`

## Phase 5: Escalation, Lawyers, Admin, Policy Radar
- [x] Escalation route cards & tracking reminders
- [x] Lawyer directory with Demo/Verified filters, appointment request, selective document sharing with expiry & revoke
- [x] Role-protected `/admin` console (first-run passcode setup + lawyer verification + policy review + approved sources + audit log)
- [x] Policy Radar before/after diff comparison with source links & human review gate

## Phase 6: RiderCam Web Trial
- [x] `/app/ridercam` foreground web trial with explicit red recording dot, timer, local storage meter, auto-delete period, clip review/attach, and honest browser limitation warnings
- [ ] Separate native Android RiderCam background recording study (explicitly planned milestone, outside web app)

## Mocked / Demo Adapters (Honesty Audit)
- **OTP:** `MOCK` adapter logs 6-digit code to server console and shows dev hint in UI clearly marked **Demo / Mock OTP**.
- **Storage:** `LOCAL` encrypted filesystem adapter under `.local-storage/` (with S3 interface ready).
- **Queue:** `MEMORY` in-process async job runner (with Redis/BullMQ architecture documented).
- **AI & Speech:** `MOCK` deterministic extraction returned by default (marked **Demo / Mock AI**), with optional server-side `gemini-helium` endpoint when `AI_PROVIDER=gemini` and `GEMINI_API_KEY` is configured.
- **Directory, Policies & Sample Cases:** Clearly marked **Demo** data. No fake partner logos, testimonials, or unverified legal claims.
