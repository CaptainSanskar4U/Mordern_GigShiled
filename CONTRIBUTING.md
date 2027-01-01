# Contributing to Mordern_GigShiled

Thanks for checking out **Mordern_GigShiled**! Contributions that improve **GigShield**, documentation, or the supporting creative pipelines are welcome.

## Getting Started

```bash
cd gigshield
npm install --legacy-peer-deps
cp .env.example .env   # optional — local demo mode works out of the box
npm run dev            # starts http://localhost:3000
```

## Before Opening a Pull Request

Run the verification suite inside `gigshield/`:

```bash
npm run typecheck      # TypeScript type checking
npm test               # Unit tests
npm run build          # Production Vite build
```

## Repository Guidelines

- Do **not** commit `.env` files, API keys, or secret tokens.
- Keep large binary renders, videos (`*.mp4`), Blender files (`*.blend`), and PDF/PPTX exports out of git (enforced by `.gitignore`).
- Write clear, scoped commit messages describing *why* the change was made.
