# GigShield — Architectural Decisions (`DECISIONS.md`)

## 1. Runtime & Framework Mapping
- **Workspace Stack:** React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + Express (`server.ts`).
- **PRD Mapping:** Where the PRD references Next.js App Router, Prisma + PostgreSQL, and `pnpm`, this build implements the exact route map, REST API contract (`/api/v1/*`), shared Zod schemas, zero-cost local-dev adapters (`MOCK` OTP, `LOCAL` encrypted file storage, `MEMORY` job queue, `MOCK` + optional server-side `GEMINI` AI provider), and PWA offline service worker directly inside the workspace's Express + Vite runtime so everything runs cleanly out of the box on port 3000.
- **Database Blueprint:** The full PostgreSQL + `pgvector` schema from PRD Section 9 is authored and maintained in `prisma/schema.prisma`, alongside `docker-compose.yml` for one-command production/local PostgreSQL, Redis, and MinIO setup.

## 2. Two Surfaces, One Design Language
- **Public Website (`/`, `/how-it-works`, `/features`, `/ridercam`, `/policy-radar`, `/safety`, `/partners`, `/about`, `/help`, `/contact`, `/privacy`, `/terms`, `/disclaimer`, `/community-rules`, `404`):** Story-driven, rich motion choreography powered by `motion` (`motion/react`), honouring **Full**, **Reduced** (`prefers-reduced-motion`), and **Lite** (auto on `Save-Data` / slow connections + manual toggle) modes.
- **Worker Web App (`/app/*`) & Admin (`/admin`):** Calm, fast, 48px+ touch targets (56px primary), zero decorative motion, offline-ready SOS screen with zero animation and zero AI calls.

## 3. Security & Privacy Choices
- **API & Auth:** Session tokens are held in JS memory and sent via `Authorization: Bearer` headers (never persisted as auth tokens in `localStorage`/`sessionStorage`). Row-level ownership checks enforce that User A cannot read, edit, or delete User B's cases or evidence.
- **Admin Console:** Role-protected with a first-run server-hashed (`scrypt`) passcode setup flow when `ADMIN_PASSCODE` env var is unset, plus audit logging of every admin action. Admins cannot view worker evidence files by default.
- **Evidence Integrity:** SHA-256 checksums are computed both client-side and server-side on upload. The UI states clearly that hashes detect later modification — they do not prove time, place, or truthfulness.
- **AI Boundaries:** Server-side Gemini (`gemini-helium`) is strictly optional and behind the `AIProvider` interface. When `AI_PROVIDER=mock` or offline, deterministic Demo extraction is returned with a visible **Demo / Mock AI** label. AI never submits, shares, or deletes anything.
- **Local Storage Safety:** Trusted contacts are cached locally so `/app/sos` works signed out and offline. Signing out explicitly asks whether to keep or clear cached trusted contacts.

## 4. Visual & Typography Choices
- **Color Tokens:** Exact PRD Section 3 Light & Dark palette (`--ink`, `--surface`, `--card`, `--navy`, `--amber`, `--sos`, `--verified`, `--muted`). Amber buttons always use `#0E1726` ink. Focus rings are 3px with 2px offset (navy on light, amber on dark/navy).
- **Fonts:** Anek Latin & Anek Devanagari (headings), Mukta (body, Latin & Devanagari with 1.75 line-height for Devanagari and zero letter-spacing), IBM Plex Mono (case IDs, hashes, timestamps).
- **Imagery:** Original flat-geometric SVG illustrations of Indian riders, drivers, and lawyers with zero real platform logos/uniforms and zero AI cliché orbs/brains.
- **PWA:** Standards-compliant `manifest.webmanifest`, PNG icons (192x192, 512x512, maskable 512x512, 180x180 apple-touch-icon), and a dedicated offline service worker (`public/sw.js`) precaching `/app/sos` and core shell assets.

## 5. Pinned Runtime Dependencies
- `react`: `^19.0.1`, `react-dom`: `^19.0.1`, `lucide-react`: `^0.546.0`
- `zod`: installed via package manager
- `motion`: installed via package manager
- `@google/genai`: `^2.4.0`
- `express`: `^4.21.2`, `dotenv`: `^17.2.3`
