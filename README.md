# KinetoFun

KinetoFun is a library of camera-controlled games for children, played with hand gestures and no controller. Hand tracking runs in the browser (MediaPipe). Families play in two ways: on a TV, using a Raspberry Pi kiosk with a webcam, and on the web, in a desktop browser with a webcam. A parent pairs a TV with their account by scanning a QR code with a phone.

This repository holds the whole product: the player web app, the TV mode, the admin console, the games, the database SQL and the Raspberry Pi kit. The app is Next.js 16 (App Router) with React 19, TypeScript and Tailwind CSS 4.

## Requirements

- Node.js 22.12 or later, on an even-numbered release line (22, 24, 26 and up). This comes from the engines fields of Vitest 5 (`^22.12.0 || ^24.0.0 || >=26.0.0`) and Vite 8 (`^20.19.0 || >=22.12.0`); odd releases such as 23 and 25 are outside the Vitest range.
- npm, which comes with Node.js.
- A PostgreSQL database for development. The app connects with TLS (the server certificate is not verified), so the database must accept TLS connections.

## Setup

Install the locked dependencies:

    npm ci

Set the environment variables below in `.env.local` at the repository root, or in the host environment. Never commit values.

| Variable | Required | What it does |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Connection string of the PostgreSQL database. Every data route fails without it. |
| `JWT_SECRET` | Yes in production | Signs the session cookie. At least 32 characters; in production the app refuses to start a request without it. In development a built-in insecure fallback is used, with a warning. `AUTH_SECRET` and `SESSION_SECRET` are accepted as alternative names. |
| `NEXT_PUBLIC_APP_URL` | Recommended | The public address of the site, for example `https://example.com`. Used for password reset links and TV join links. It must be an `https` address (`http` is accepted only on a loopback host such as `localhost`); any other value is ignored with a warning. In production it falls back to `https://kineto.fun` when it is not set or not usable. Set it before `npm run build`, because the build may fix the value. In development without it, links use the address the dev server was reached on when that is a loopback or private network address, so a phone on the same network can open them. |
| `RESEND_API_KEY` | Optional | Key for sending email through Resend. Without it, no email is sent and the server log records only the recipient and subject, not the message. The database holds only a hash of each reset token, so testing the password reset flow end to end needs a development key. |
| `EMAIL_FROM` | Optional | Sender of outgoing email. Defaults to Resend's shared test sender. |
| `S3_COVERS_BUCKET` | Optional | Bucket for game cover images uploaded in the admin console. |
| `S3_COVERS_PUBLIC_BASE_URL` | Optional | Public `https://` origin that serves that bucket. |
| `AWS_REGION` | Optional | Region of the cover bucket. |
| `AWS_ACCESS_KEY_ID` | Optional | Credentials for the cover bucket. |
| `AWS_SECRET_ACCESS_KEY` | Optional | Credentials for the cover bucket. |

The five `S3_*` and `AWS_*` variables are needed together, and only for cover uploads. Without them the upload endpoint answers 503 and everything else works.

Some scripts in `scripts/` read their own variables: `scripts/dump-database.mjs` (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`), `scripts/audit-tv-sizes.mjs` (`CHROME_PATH`, to choose the Chrome binary) and `scripts/smoke-s3.mjs` (the cover bucket variables above).

### Database

The SQL lives in `supabase/`:

- `supabase/schema.sql` is the base schema. It creates the `games` table that the migrations later alter, but it predates the latest migrations (for example it has no `tv_ready` column).
- `supabase/migrations/` holds numbered migrations, applied in numeric order. The numbering has a gap (there is no `0002`).
- `supabase/seed_*.sql` files hold game seed data.

The runner executes one SQL file against the database named by `DATABASE_URL` in `.env.local`:

    node scripts/run-migration.mjs supabase/schema.sql

For an empty development database, run `supabase/schema.sql` first, then every file in `supabase/migrations/` in numeric order, then the seed files you want. Running a migration before `schema.sql` fails, because the first migration that touches `games` (`0004`) assumes the table exists. The statements are written with `if not exists` where the syntax allows it, so re-running a file is meant to be safe. This procedure has not been run end to end on a fresh database.

For an existing database, run only the migrations it has not had yet.

Local development and tests must use a development database, never production. Check `DATABASE_URL` before you start the dev server or run a migration.

## Running

Start the development server on http://localhost:3000:

    npm run dev

Before it starts, `npm run dev` copies the MediaPipe WASM runtime from `node_modules` into `public/mediapipe/`.

Games are built separately. Run this once, and again after a game changes:

    npm run build:games

It goes through every folder in `games/` and writes the result to `public/games/<name>/`. A folder with plain HTML is copied as it is. A Vite game is installed and built, and its `dist/` is copied. A Next.js game is built as a static export and copied to `public/games/<name>/out/`. Each build then gets a small patch so the platform's Back button follows the player's hand. Game folders with a `package.json` install their own dependencies, so this step needs network access and takes a while. To build chosen games only, pass folder names: `npm run build:games -- air-painting alphabet-zoo`. `public/games/` is generated and is not committed. A game that has not been built shows an empty frame.

Production build and start:

    npm run build
    npm start

`npm run build` runs the game build and then `next build`.

## Checks

    npm run lint
    npm run typecheck
    npm test

`npm test` runs the Vitest unit tests in `src/**/*.test.ts` (Node environment, no browser). The Raspberry Pi kit has its own Python tests, described in its README.

CI runs lint, typecheck, the tests and `npm audit` (failing on high or critical findings) on every push and pull request. Dependabot proposes dependency updates every week against the `dev` branch.

## Project layout

- `src/app/` holds the routes, grouped by audience:
  - `(app)` is the player site: home, game library, leaderboard, shop, profile, settings and the legal pages.
  - `(auth)` is sign-up, login and password reset.
  - `(play)` is the page that runs a game in a frame.
  - `(tv)` is the TV mode, starting at `/tvsetup`, with hand-driven menus.
  - `(tv-join)` is the page a phone opens after scanning the TV's QR code.
  - `(superadmin)` is the admin console, at `/superadmin`.
  - `api/` holds the route handlers.
  - `src/proxy.ts` checks the session cookie and redirects protected pages.
- `src/features/` holds one folder per feature (auth, games, hand-input, home-film, i18n, rewards, scores, sessions, settings, tv). Hand tracking and the hand cursor are in `hand-input`.
- `src/lib/` holds shared server and domain code: `auth`, `db` (the Postgres client), `data` (repositories), `email`, `http` (the public site address), `i18n`, `rewards` and `tv` (pairing).
- `src/components/` holds shared interface components.
- `src/games/registry.ts` maps each game to its built files in `public/games/`.
- `games/` holds the source of each game, one folder per game.
- `public/` holds static files. `public/games/` and the WASM files under `public/mediapipe/` are generated.
- `scripts/` holds build and maintenance scripts: the game build, the MediaPipe copy, the migration runner, the database dump and the TV readiness audits.
- `supabase/` holds the database schema, migrations and seed data.
- `device/raspberry-pi/` holds the Raspberry Pi TV kit.

## Raspberry Pi TV kit

A Raspberry Pi with a USB webcam, plugged into the family TV, boots straight into a full-screen Chromium on the TV pairing page. The kit sets this up: the kiosk start-up, the boot splash, the Wi-Fi setup portal for a unit with no network, the time sync, and a read-only mode with a journalled data partition that protects the card against power cuts. It is installed from a laptop with `device/install-unit.sh`, which copies a kit bundle built from one commit to the unit over SSH and runs `device/raspberry-pi/setup.sh` there; no unit holds the repository. Hardware, install steps, Wi-Fi setup and troubleshooting are in [`device/raspberry-pi/README.md`](device/raspberry-pi/README.md).
