# GigShield Website: Master Build Prompt (PRD)

A self-contained implementation prompt for the public website and worker web app.

## 0. How to use this prompt

You are a senior product designer, motion designer, full-stack engineer and security engineer. Build **GigShield** exactly as specified here.

- First deliver everything in **Section 18**, then work in the phase order in **Section 14**.
- Maintain `PROGRESS.md` (phase status, working features, mocked adapters, blockers) and `DECISIONS.md` (architectural choices).
- After each phase, run it, test it against the quality gate in **Section 17**, and report what works, what is mocked and what is blocked.
- Never skip a phase or move forward until the current phase passes Section 17.
- Never present a mock as a working feature.
- Where this document is silent, choose the simpler and more accessible option and record the choice in `DECISIONS.md`.

## 1. Product and principles

GigShield is a protection and case-management platform for gig workers in India (food and grocery delivery, courier, ride-hailing). It helps a worker from the moment something goes wrong until they have pursued the right resolution: emergency help, voice reporting, evidence preservation, case file, platform appeal, escalation, lawyer handoff and recovery support.

**Brand promise:** One platform. One organised case. A clear path from incident to resolution.

**Audiences:** (1) workers, often on low-cost Android phones, patchy data, stressed, with mixed literacy; (2) lawyers, legal aid and worker organisations; (3) supporters, press and partners.

**Non-negotiable rules**

- Safety comes before AI, forms and animation.
- The AI organises and drafts. The worker decides and approves.
- Never invent facts, law, policies, APIs, partners, statistics or testimonials.
- Never say a complaint was submitted when it was only drafted.
- Never promise justice, compensation, reinstatement or money.
- GigShield is not a law firm. Say so wherever legal information appears.
- All sample data is visibly labelled **Demo**.

## 2. Two surfaces, one design language

1. **Public website:** cinematic, story-driven, rich motion.
2. **Worker web app (installable PWA):** calm, fast, large controls, only functional motion.

This split is deliberate. A person who has just been assaulted or suspended must never wait for an animation.

## 3. Brand and visual design

**Concept:** “From chaos to case file.” Scattered fragments (chat bubbles, a payment slip, a map pin, a photo, a clock) are gathered by a protective line into one orderly file. This motif drives the logo, hero, loaders and transitions.

**Logo:** wordmark “GigShield” plus an original mark: a rounded shield outline drawn as one continuous route line that ends in a location dot. Deliver SVG in full colour, mono and reversed, plus favicon and PWA icons.

**Colour tokens**

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `--ink` | `#0E1726` | `#F2F5FA` | text |
| `--surface` | `#F7F5F0` | `#0B1220` | page |
| `--card` | `#FFFFFF` | `#141D2E` | panels |
| `--navy` | `#132A4A` | `#1D3B66` | hero, header |
| `--amber` | `#F2A93B` | `#FFB84D` | primary action, shield line |
| `--sos` | `#C8102E` | `#FF4D61` | emergency only |
| `--verified` | `#137A55` | `#4CC79A` | verified states |
| `--muted` | `#596275` | `#A7B1C2` | secondary text |

Amber buttons use dark text (`#0E1726`) in both themes. Text on the SOS red is white in light theme and `#0E1726` in dark theme. Amber is never the only outline or focus colour on a light surface, because its contrast there is too low. Red is never decorative. Check every pair for WCAG 2.2 AA. Status is always shown with icon and word, not colour alone.

**Type:** Anek Latin and Anek Devanagari for headings; Mukta for body (Latin and Devanagari); IBM Plex Mono for case IDs, hashes and timestamps. Self-host subsets with system fallbacks. Fluid scale: display `clamp(2.5rem, 6vw, 5.5rem)`, H1 `clamp(2rem, 4vw, 3.5rem)`, H2 `clamp(1.5rem, 3vw, 2.5rem)`, body 17px minimum, line height 1.6 (1.75 for Devanagari). Never letter-space or split Devanagari into single characters.

**Layout:** 12-column grid on desktop, 8 on tablet, 4 on mobile; max width 1200px; spacing on a 4px base; radii 8, 16 and 28px; soft, low shadows. Touch targets at least 48px, primary actions 56px.

**Imagery:** original flat-geometric SVG illustrations of Indian riders, drivers and lawyers of varied gender and age; no real platform uniforms or logos; no robot, brain or glowing-orb AI clichés; no stock photos presented as real users. Icons: one consistent 2px-stroke set.

**Voice:** plain, steady, respectful. Short sentences. “You decide what gets shared.” Not “Leverage AI-driven redressal.”

## 4. Motion system

**Tokens:** instant 100ms; quick 180ms; base 280ms; slow 520ms; story 900ms. Easing: enter `cubic-bezier(0.16,1,0.3,1)`, exit `cubic-bezier(0.7,0,0.84,0)`, move `cubic-bezier(0.65,0,0.35,1)`. Springs: stiffness 260, damping 26.

**Rules:** animate only transform, opacity, clip-path, SVG stroke and colour; accordion height is the one exception. Scroll reveals run once: 24px rise plus fade, 70ms stagger, maximum six staggered items. No scroll hijacking. At most one pinned sequence per page, and it can be scrolled past normally. No autoplay sound.

**Motion modes:** *Full*; *Reduced* (from `prefers-reduced-motion`: crossfades only; no parallax, smooth scrolling, morphing or looping; pinned scenes become static stacked panels); *Lite* (auto on Save-Data or slow connections, also a manual toggle: no video, no smooth-scroll library, static illustrations).

**Micro-interactions**

- Primary button: hover lifts 2px and a soft white sheen crosses once; press scales to 0.97; loading turns the label into a progress ring; success draws a tick. Success appears only after the server confirms.
- Text link: underline draws from left in 180ms.
- Card: hover lifts 4px, border turns amber, icon path redraws. On touch, use a press state instead.
- Inputs: label floats, 3px focus ring with 2px offset (navy on light surfaces, amber on dark or navy), errors slide down with icon and fix instruction. No shaking.
- Accordion: height and chevron, 280ms.
- Toggle: thumb spring, state word changes beside it.
- Toast: slides from bottom on mobile, top right on desktop; errors stay until dismissed.
- Skeletons: slow shimmer, replaced by crossfade.

**Page transitions:** 280ms. The outgoing page fades to 0 while an amber route line sweeps the top; the incoming page rises 12px. Opening a case card morphs it into the case header (shared element). Browser back restores scroll. Focus moves to the new H1. SOS has no transition.

## 5. Global components

- **Header:** logo; How it works, Features, RiderCam, Policy Radar, Safety, Partners; language switch (English, हिन्दी, मराठी); “Sign in”; “Start a case”. Transparent over hero, becomes solid and shrinks from 80px to 64px after 40px of scroll. Hides on scroll down, returns on scroll up.
- **Mobile menu:** full-screen sheet expanding from the menu button; links stagger in; focus trapped; Esc closes.
- **SOS button:** persistent, red, labelled “SOS” with icon, bottom right on every page above all layers. No pulsing loop.
- **Footer:** sitemap, language, motion mode, privacy, terms, disclaimer, grievance contact, emergency number 112.
- **Also:** breadcrumbs, modal, bottom sheet, tabs, stepper, timeline, evidence tile, status chip, consent panel, source citation card (title, publisher, effective date, retrieved date, link), certainty label (**Verified**, **You said**, **AI reading**, **Unknown**), empty, error, offline and permission-denied states. Every data view implements all of these states.

## 6. Public website, page by page

### 6.1 Home `/`

**A. Intro (first visit only, 900ms max, skippable):** the route line draws the shield, then moves into the header. It plays inside the header logo area, never as a full-screen overlay, so content is visible and clickable from the start.

**B. Hero:** navy background. H1: “When work goes wrong, you should not stand alone.” Sub: “Record what happened, keep your proof safe and prepare your complaint, in your language.” Buttons: “Start a case” and “See how it works”. Right side (below on mobile): a phone illustration surrounded by drifting fragments that assemble into a case file over 2.4s, then rest. Pointer movement gives at most 8px parallax on desktop.

**C. Problem strip:** four large tappable situations: Assaulted or threatened; False complaint; ID suspended; Payment withheld. Selecting one morphs the panel to show the first three steps GigShield would take.

**D. Pinned story, “One bad day”:** five scenes scrubbed by scroll, labelled as an illustrative example. (1) A suspension notice drops onto a rider’s phone. (2) A waveform turns into Hindi text, then a structured summary. (3) Screenshots fly into a vault and each gets a hash tag. (4) A case file builds line by line. (5) The worker taps Approve; status reads “Ready to submit”, then “Submitted by you” after the worker confirms. A side progress rail allows jumping between scenes.

**E. Feature grid:** SOS, Voice report, Evidence Vault, Case File, Appeals, Escalation, Lawyers, RiderCam, Policy Radar, Support. Each card has a 1.2s hover or in-view icon animation and an availability chip: Available, In testing or Planned. Chips are driven by configuration.

**F. “You stay in control”:** an interactive consent demo. Toggle which demo files are shared and watch the recipient preview update live.

**G. Honest limits:** two columns, “What GigShield does” and “What it cannot do”.

**H. Language showcase:** the same sentence crossfades between three languages, with a pause control.

**I. Final call:** “Keep your record before you need it.” Buttons to start and to install.

### 6.2 How It Works `/how-it-works`

Vertical journey of ten steps: open, explain, answer questions, upload, checklist, case file, approve appeal, submit, track, escalate. A central line fills with scroll; each node opens to show what you do, what GigShield does and what needs a human. Tabs switch between the suspension journey and the assault journey. The assault journey starts with emergency help and says clearly that serious danger never waits for a company process.

### 6.3 Features `/features`

Sticky category nav (Protect, Record, Act, Stay informed, Recover). Each feature gets an alternating image and text block with an interactive demo using demo data, a limitation note and availability chip.

### 6.4 RiderCam `/ridercam`

Hero: a handlebar view illustration with a clear red-dot recording indicator. Sections: start and stop control; local encrypted storage diagram; choose-a-clip demo on a scrubber; storage and retention calculator that states its assumptions; privacy of customers and bystanders; honest limits (background camera restrictions, battery, heat, storage, phone differences). State that the web version records only while open in the foreground, and the Android app is a separate later milestone. No covert mode exists.

### 6.5 Policy Radar `/policy-radar`

An animated before-and-after comparison: removed text strikes through, added text highlights, then a plain-language summary appears. Filters by worker type and topic. Every item shows source link, publication date, effective date and review status. Only human-reviewed items are public.

### 6.6 Safety and Privacy `/safety`

Interactive data-flow diagram showing device, server, AI provider and recipient; tap a node to see what it receives and for how long. Explain encryption, hashes (they detect later changes; they do not prove time, place or truth), deletion, lost phone and offline behaviour.

### 6.7 Partners `/partners`

Paths for lawyers, legal aid bodies and worker organisations. Application form with practice areas, city, languages and enrolment details. State that listings are verified manually. No partner logos until real agreements exist.

### 6.8 Other pages

- `/about`: mission, principles, team placeholders marked for replacement.
- `/help`: searchable FAQ with instant filtering.
- `/contact`: validated form and grievance officer placeholder.
- `/privacy`, `/terms`, `/disclaimer`, `/community-rules`: readable layouts with side index, marked “Draft, needs legal review”.
- `404`: the route line wanders and returns to a Home button. Error page offers retry and SOS.

### 6.9 Motion choreography, section by section

Build every row. “In view” means 30% of the element is visible. In Reduced mode each row shows its final state with a fade of 180ms or less. Lite mode shows the final state at once.

| Where | Trigger | What moves | Timing |
| --- | --- | --- | --- |
| Hero headline | page load | lines rise 24px and fade, whole lines only | 520ms, 90ms apart |
| Hero fragments | 300ms after load | five fragments follow curved paths into the case file; the route line closes around it; a tick draws | 2400ms, once |
| Hero scroll | first 60% of hero | case file scales 1 to 0.92, background route shifts 40px | tied to scroll |
| Problem strip | tap | chosen card widens, three steps stagger in, others dim to 60% | 280ms, 70ms apart |
| Story 1: notice | scroll 0 to 20% | notice drops, phone tilts 3 degrees and settles | scrubbed |
| Story 2: voice | 20 to 40% | waveform bars flatten into text lines, then into labelled fields | scrubbed |
| Story 3: vault | 40 to 60% | three screenshots arc into the vault, door closes, hash tags type in | scrubbed |
| Story 4: case file | 60 to 80% | section rows draw, certainty chips stamp in one by one | scrubbed |
| Story 5: approve | 80 to 100% | button press, status chip flips to Ready to submit, then Submitted by you after a simulated confirmation | scrubbed |
| SOS card icon | hover or in view | ring expands once | 1200ms |
| Voice icon | hover or in view | five bars rise and settle | 1200ms |
| Vault icon | hover or in view | lock shackle closes | 600ms |
| Case file and appeal icons | hover or in view | lines draw; envelope folds and lifts | 900ms |
| Escalation and lawyer icons | hover or in view | three steps light in order; two profile cards meet | 900ms |
| RiderCam, Radar, Support icons | hover or in view | red dot fades in; one radar sweep; two hands meet | 1200ms |
| Consent demo | toggle | file flies to or from recipient preview, count updates | 520ms |
| Honest limits | in view | ticks and dashes draw row by row | 70ms apart |
| Language showcase | every 4s, pausable | sentence crossfades | 520ms |
| Final call | in view | route line draws from page edge into the button | 900ms |
| How It Works line | scroll | line fills; each node pops and its panel opens on tap | scrubbed; 280ms |
| Features blocks | in view | image slides 32px from its side, text rises | 520ms |
| RiderCam hero | in view | road lines drift for 3s then stop; recording dot and timer appear | 3000ms |
| RiderCam clip demo | drag or arrow keys | thumbnail follows the handle; selected range lifts into a case card | follows input |
| Storage calculator | slider change | bar and figure update | 180ms |
| Policy comparison | in view or replay button | strike-through, then highlight, then summary card | 1800ms total |
| Data-flow diagram | in view, then tap | paths draw, one dot travels each path once, tapped node expands | 1400ms; 280ms |
| Partners form | step change | step slides 24px, progress line extends | 280ms |
| About, Help, Contact, legal | in view or input | standard reveal; FAQ filtering fades; legal side index marker slides | 280ms |
| 404 | load | route line wanders, then points to Home | 1600ms |
| App: record | while recording | waveform follows real microphone level | live |
| App: upload | progress | ring fills, then tile settles into grid | real progress |
| App: status change | server confirms | stepper line extends and tick draws | 520ms |

The story section is 400vh tall on desktop. On mobile it is not pinned: the five scenes stack and each plays once in view. Never show a success animation for something that has not happened.

### 6.10 Page copy

Use this English copy. Hindi and Marathi need human translation and review.

| Page | Headline | Supporting line | Main button |
| --- | --- | --- | --- |
| How It Works | From “something’s wrong” to one clear case. | See each step, and who does what. | Start a case |
| Features | Help for every stage. | Protect, record, act and recover. | Start a case |
| RiderCam | You press record. You decide what’s shared. | Optional recording kept on your phone. | Try the demo |
| Policy Radar | Know when the rules change. | Plain explanations with sources. | See updates |
| Safety and Privacy | Your record stays under your control. | See where your data goes and why. | View your choices |
| Partners | Help workers with a clear case in hand. | For lawyers, legal aid and worker groups. | Apply |
| About | No worker should face it alone. | Why GigShield exists. | How it works |
| Help | What do you need help with? | Search common questions. | Contact us |
| Contact | Talk to us. | For emergencies call 112, not this form. | Send message |
| 404 | This route ends here. | The page may have moved. | Go home |

### 6.11 Feature demos

All demos run in the browser on Demo data and send nothing.

- **SOS:** a phone preview where buttons show what would open.
- **Voice report:** play a sample sentence and watch fields fill; edit any field.
- **Evidence Vault:** drag sample files in; switch grid and timeline.
- **Case File and Appeals:** edit a sample line, preview, approve, and see the status stay Ready to submit until confirmed.
- **Escalation and Lawyers:** choose an issue to see route cards; filter sample profiles marked Demo.
- **RiderCam, Policy Radar, Support:** scrubber, comparison and filterable sample cards.

## 7. Worker web app

Bottom navigation on mobile (Home, Cases, Report, Vault, More); side rail on desktop. Autosave everywhere. One primary action per screen.

### 7.1 Onboarding and sign-in

Language first (large buttons with audio sample), phone OTP, plain-language consent with separate optional toggles, worker type and platforms, up to three trusted contacts (optional), app lock PIN. Stepper slides horizontally. Every optional step can be skipped.

### 7.2 Home

Greeting, large “Report a problem” button, open cases with next action and due date, pending reminders, one Policy Radar alert, install prompt. Empty state explains the first step.

### 7.3 SOS `/app/sos`

Works signed out and offline. Loads with no animation and no AI call. Large buttons: Call 112; Message trusted contacts; Share my location (asks permission, shows accuracy and a text fallback); Record a note; Safety steps; Find nearby help (opens the maps app). A browser cannot silently call or send messages: the buttons open the dialler or SMS app and the UI says so. Press-and-hold of 1.5s with a filling ring applies only to messaging contacts, to prevent accidents. Calling 112 is a single tap. Keyboard and screen reader users get a confirm step instead of the hold. Trusted contacts are cached on the device so this works offline, and signing out asks whether to keep them.

### 7.4 Voice report `/app/report`

Large mic button, live waveform driven by real input level, timer, pause and redo, live transcript, type-instead option. Ask permission only on tap and explain why. Then an “Is this right?” screen with editable fields: category, date, time, place, platform, what happened. Follow-up questions appear one at a time with Skip and “I don’t know”. Urgent danger words or answers surface the SOS card immediately, by rule as well as by model.

### 7.5 Case workspace `/app/cases/[id]`

Header with case ID, category, status and next action. Tabs: Overview, Timeline, Evidence, Case file, Appeal, History. Statuses: Draft, Evidence gathering, Ready for review, Approved, Submitted by worker, Awaiting response, Responded, Escalating, Closed. Status changes animate along a stepper.

### 7.6 Evidence Vault

Upload from camera, gallery, files or audio recorder. Per-file progress, resumable, queued offline. Preserve the original; make redacted copies separately. Show SHA-256, capture and upload times, source and access log. Checklist marks each item Have, Missing or Cannot get, with how to obtain it. Grid and timeline views, full-screen viewer with pinch zoom. Delete asks for confirmation and states what happens to shared copies and backups.

### 7.7 Case file

Sixteen sections: case ID; worker details with privacy controls; category; summary; date, time, location; platform; timeline; evidence inventory; missing evidence; platform policies; possibly relevant legal provisions; possible rights concerns; next actions; requested resolution; complaint drafts; status and response history. Every statement has a certainty label and links to its evidence or source. Inline editing with version history. No citation appears unless retrieved from the approved source library; otherwise show “Not verified”. Export to PDF with Devanagari fonts embedded.

### 7.8 Appeal and submission

Steps: recipient and official channel (with last-verified date); editable draft; choose attachments; optional redaction; exact preview; consent tick; **Approve**. Then a guided checklist: copy text, download bundle, open official channel, send it yourself, return and enter reference number, date and screenshot. Only then does status become Submitted by worker. Any edit after approval cancels the approval. No unofficial automation or credential collection.

### 7.9 Tracking and escalation

Timeline of submissions and responses, follow-up reminders (dates editable), paste or upload replies. Escalation shows possible routes as cards with who it is for, what you need, limits, source and “get qualified advice” notes. Assault and threats show police and emergency routes immediately, without waiting for a platform reply.

### 7.10 Lawyers

Filters: city, language, expertise, legal aid. Profiles show Verified (with check date) or Unverified. Request appointment; choose exactly which documents to share; set expiry; revoke at any time, with a note that downloaded copies cannot be recalled.

### 7.11 Policy alerts, RiderCam, support, settings

- **Alerts:** feed with severity, plain summary, source and “Does this affect you?”
- **RiderCam web:** explicit start, permanent red indicator and timer, stop button, local segments encrypted with a key protected by the app PIN, a persistent storage request with a warning that the browser may still delete data, storage meter, auto-delete period, review and attach chosen clips only. Warn that recording stops if the app leaves the foreground.
- **Support:** verified schemes and organisations only, each with source and last-checked date. No loan or compensation promises.
- **Settings:** language, motion mode, text size, app lock, contacts, consents, shared access, export all data, delete account, device sign-out.

### 7.12 Admin

Role-based console with two-factor sign-in: verify lawyers, review policy changes, manage approved sources and grievance channels. Admins cannot open case evidence by default. Every admin action is logged.

## 8. Architecture

```mermaid
flowchart LR
  W[Website and PWA] --> A[API and auth]
  W --> L[Encrypted local store and offline queue]
  A --> D[(PostgreSQL)]
  A --> S[(Private object storage)]
  A --> Q[Job queue]
  Q --> AI[Speech, language model and retrieval]
  Q --> P[Policy monitor]
  AI --> D
  P --> D
```

**Stack:**
- **Framework:** Next.js (App Router), TypeScript, Tailwind CSS
- **Validation:** Zod (shared between frontend forms and `/api/v1` routes)
- **Motion:** `motion` (`motion/react`) for UI motion; GSAP ScrollTrigger and Lenis only on public pages and lazy-loaded
- **i18n:** `next-intl`
- **Database:** PostgreSQL with Prisma and `pgvector`
- **Storage:** S3-compatible SDK (MinIO or local encrypted filesystem adapter in dev)
- **Queue:** BullMQ + Redis (with an in-process async fallback for local dev)
- **Offline:** Service worker and IndexedDB
- **AI & Speech:** Behind a provider interface so models can be swapped cleanly

Use current stable versions and pin them in `package.json`.

## 9. Data and API

**Tables:** `users`, `worker_profiles`, `trusted_contacts`, `consents`, `devices`, `sessions`, `cases`, `case_events`, `statements`, `evidence`, `evidence_access_logs`, `case_file_versions`, `complaints`, `complaint_attachments`, `responses`, `reminders`, `escalations`, `notifications`, `share_grants`, `lawyers`, `appointments`, `sources`, `source_versions`, `policy_changes`, `alerts`, `audit_logs`. Every record has ID and timestamps; case records have owner ID and enforce row-level authorisation.

**Endpoints under `/api/v1`:**

- `auth/otp/request`, `auth/otp/verify`, `auth/logout`
- `trusted-contacts`, `consents`, `reminders`, `escalations`, `notifications`
- `cases` (create, list, read, update, close)
- `cases/{id}/statements`, `/transcribe`, `/questions`
- `cases/{id}/evidence` (upload start, complete, view, delete)
- `cases/{id}/case-file` (generate, edit, export)
- `cases/{id}/complaints` (draft, approve, record-submission, responses)
- `shares` (grant, revoke), `lawyers`, `appointments`, `policy-changes`, `me/export`, `me/delete`
- `admin/*` (role-protected admin actions for lawyer verification, policy review, approved sources and grievance channels)

Validate all input with shared Zod schemas, use idempotency keys for create and upload, and return errors with a code, plain message and next step.

## 10. AI behaviour and boundaries

Separate steps: transcribe, extract facts, classify, ask follow-ups, retrieve sources, draft, verify citations. Outputs are structured and schema-validated. Uploaded text is untrusted data and can never issue instructions. The AI cannot submit, share or delete anything. Low confidence means asking the worker. If AI is unavailable, the worker can still type, upload, build a manual case file and use SOS. Test with Hindi, Marathi, English and mixed speech, and publish measured error rates internally before release.

## 11. Security, privacy and legal care

TLS; encryption at rest with managed keys; short-lived signed file links; malware scanning; rate limits; OTP abuse protection; CSP; secure cookies; no personal data in logs or analytics; encrypted, tested backups; incident response plan. Design for India’s Digital Personal Data Protection Act, 2023 and its rules: purpose-specific consent, withdrawal, access, correction, erasure and breach handling. A lawyer must confirm current obligations, recording and consent law, labour and gig-worker provisions, and every public legal statement before launch.

Handle: stolen phone (app lock, remote sign-out); shared phone (quick lock, neutral notifications); lost phone (only synced data can be recovered, so say what is not synced); no internet (SOS dialling, notes and capture work, uploads queue with visible state).

## 12. Accessibility, performance, SEO

- WCAG 2.2 AA, keyboard operable, screen reader labels, captions, 200% zoom, 320px width, “read aloud” on key screens.
- Targets on a mid-range Android over slow 4G: LCP under 2.5s, INP under 200ms, CLS under 0.1; app route JavaScript under 180KB compressed; illustrations as optimised SVG; 60fps motion, with effects removed if it cannot hold.
- Public pages server-rendered with localised URLs, metadata, sitemap and social images. App pages are not indexed.

## 13. Acceptance criteria

- A new user completes the false-complaint journey on a phone, in each of the three languages.
- SOS opens and dials with no network data and no sign-in after first install.
- No file leaves the account without a preview and approval.
- Nothing shows Submitted without the worker’s confirmation.
- Every legal or policy claim links to a stored source or reads Not verified.
- Users cannot reach another user’s case (automated tests).
- Reduced and Lite modes expose all content and functions.
- No placeholder button is presented as working.

## 14. Build order

| Phase | Delivers | Complexity |
| --- | --- | --- |
| 1 | Design tokens, core components, motion modes, sign-in, database, local-dev adapters, and a minimal launchpad at `/` linking to `/app` (replaced in Phase 4) | Medium |
| 2 | The false-complaint journey end to end in English: typed and voice report, Evidence Vault, case file, appeal approval, guided submission, tracking | High |
| 3 | Hindi and Marathi, offline queue, SOS, assault journey | High |
| 4 | Full public website with all motion choreography | High |
| 5 | Escalation, lawyers, admin, Policy Radar | High |
| 6 | RiderCam web trial; separate native Android study | Very high |

Security, accessibility and testing apply in every phase. A phase is finished only when it passes the quality gate in **Section 17**.

## 15. Repository structure and local-dev adapters

Use `pnpm` and a clean Next.js App Router structure:

- `src/app/(public)/` — marketing pages (SSG/SSR, GSAP/Lenis lazy-loaded)
- `src/app/app/` — worker PWA (zero marketing bundles, offline-first)
- `src/app/admin/` — role-protected admin console
- `src/app/api/v1/` — REST route handlers
- `src/components/` — `ui/` (primitives), `public/` (motion/story), `app/` (PWA)
- `src/lib/` — `auth/`, `db/`, `storage/`, `queue/`, `ai/`, `i18n/`, `validators/`
- `prisma/` — schema, migrations, and clearly labelled Demo seed data
- `tests/` — unit, API authorisation, and Playwright E2E tests

**Zero-cost local-dev adapters (required in Phase 1):** Every external service sits behind a TypeScript interface in `src/lib/` with a real provider and a `MOCK` provider controlled by env vars:

- **OTP:** `MOCK` logs the 6-digit code to the server console and returns a `devHint` only when `NODE_ENV=development`.
- **Storage:** `LOCAL` writes encrypted blobs to `.local-storage/` and serves signed local URLs; `S3` uses S3-compatible storage.
- **AI & Speech:** `MOCK` returns deterministic, schema-valid Demo transcripts, extracted facts and citations (clearly labelled **Demo / Mock AI** in the UI).
- **Queue:** `MEMORY` runs jobs asynchronously in-process; `REDIS` uses BullMQ.

Every mocked feature must display a visible **Demo / Mock** badge in dev and be listed under “Mocked” in the phase report.

## 16. Environment variables and feature flags

Provide `.env.example` with safe local defaults and zero real secrets:

- `DATABASE_URL` (PostgreSQL with `pgvector`)
- `AUTH_SECRET`, `ENCRYPTION_MASTER_KEY`
- `OTP_PROVIDER=mock|sms`
- `STORAGE_PROVIDER=local|s3`
- `QUEUE_PROVIDER=memory|redis`
- `AI_PROVIDER=mock|openai|gemini`
- `FEATURE_FLAGS_JSON` — drives the availability chips (`Available`, `In testing`, `Planned`) on the public site and disables unfinished routes cleanly.

## 17. Phase quality gate

A phase is complete only when all of the following pass and are reported with command output:

1. **Build & Types:** `pnpm typecheck`, `pnpm lint`, and `pnpm build` succeed with zero errors.
2. **Automated Tests:**
   - Unit tests for validators, state transitions (e.g., approval invalidated on edit), and citation verification.
   - Row-level authorisation tests proving User A cannot read, edit, or delete User B's cases or evidence.
   - Playwright E2E tests covering the phase's core user journeys on a 360px mobile viewport.
3. **Accessibility & Motion:** Keyboard navigation works end-to-end; `prefers-reduced-motion` and Lite mode expose all content and actions; colour contrast meets WCAG 2.2 AA.
4. **Performance:** Verify `/app` client JS bundle stays under 180KB compressed; no GSAP/Lenis imported in `/app`.
5. **Honesty Audit:** Confirm no mocked action is presented as real, no placeholder button fails silently, and `PROGRESS.md` + `DECISIONS.md` are updated.

## 18. Pre-build deliverables (deliver first)

Before writing feature code for Phase 1, create and verify these foundational files:

1. `DECISIONS.md` — initial architectural decisions, pinned package versions, and local-dev adapter choices.
2. `PROGRESS.md` — phase-by-phase checklist mapping Sections 13 and 14.
3. `.env.example` and `docker-compose.yml` (PostgreSQL + `pgvector`, optional Redis/MinIO) for one-command local setup.
4. `prisma/schema.prisma` — complete data model from Section 9 with indexes and ownership foreign keys.
5. `src/lib/validators/` — shared Zod schemas for API inputs, structured AI outputs, and case-file sections.
6. `src/styles/tokens.css` & `public/brand/` — all colour/type/motion tokens from Sections 3–4, plus the original GigShield SVG logo (full colour, mono, reversed) and PWA icon set.

Stop after delivering Section 18, report the created files and verification results, and then proceed to Phase 1.