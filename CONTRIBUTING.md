# Contributing to WePosted

Thanks for helping. Issues and pull requests are welcome.

## Setup

```bash
npm install
cp .env.example .env   # set AUTH_SECRET
npm run dev            # http://localhost:3000, "Continue as dev user"
```

Demo mode (no API key) and `WEPOSTED_SANDBOX=true` (pretend accounts) are enough for most work.

## Before you open a pull request

```bash
npm run typecheck
npm test
npm run build
```

- Keep pull requests focused on one change, and describe what you tested.
- Database changes: add a new numbered file in `migrations/` (never edit one that has shipped) and update `src/db/schema.ts` to match.
- New operations go in `src/ops/` and new platforms in `src/platforms/`. See [docs/API.md](docs/API.md) and [docs/ADDING_A_PLATFORM.md](docs/ADDING_A_PLATFORM.md). The [channel plan](docs/CHANNELS.md) says which channels still need someone with a real account to try them, which is a good first contribution.
- AI prompts: keep the system prompt stable (it is cached) and put per-request text in the user message, inside tags. Treat website text and anything else from outside as untrusted data.
- To test against Postgres, set `TEST_DATABASE_URL` to a server where you may create databases and run `npx vitest run --no-file-parallelism`.

## How the app's screens are built

`tests/design.test.ts` checks the numbers. The post previews are the exception: they copy each network's own look.

- **Gaps:** 4, 8, 12, 16, 24, 32, 48 or 64 px. Rows 12, cards and form fields 24, title to content 32, sections 48
- **Corners:** 6 px for tags, 10 for buttons, fields and rows, 14 for cards and dialogs
- **Weights:** 400 for text, 500 for titles and buttons
- **Width:** 640 px for forms and reading, 960 for most screens, 1,200 for wide ones
- **One screen, one job:** one bright button, three numbers in a row and five table columns at most. Results first, their settings one click away
- **Space before lines, lines before boxes.** No card inside a card
- Every screen has an empty, a loading and an error state, and works at 360 px

## Ground rules

- Nothing is published without a person's approval. AI output is always a draft.
- Never risk posting twice. If the outcome is unknown, stop and ask the person.
- Facts the AI adds must be flagged.
- Keep it simple for the person using it. WePosted isn't a CRM, a lead tool or a workflow builder, and doesn't comment or message for people.
- By contributing you agree your contribution is licensed under AGPL-3.0, the project's license.

Please follow our [Code of Conduct](CODE_OF_CONDUCT.md).
