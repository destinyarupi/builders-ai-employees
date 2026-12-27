# Builder's AI Employees

A self-hosted team of four AI employees that run on your own computer or server with your own Anthropic API key. They prepare work on a schedule; nothing goes out without your approval.

- **Product Researcher:** one problem worth solving each week, with proof and a build brief.
- **Client Outreach:** companies with a fresh, dated reason to write, and a personal first email.
- **Career Manager:** open roles that fit, a fitted resume, a letter, and answers for the form.
- **Social Media Manager:** post ideas, drafts in your voice, photo requests, and weekly trends.

## Quick start with Docker Compose

You need Docker and Docker Compose installed.

1. Clone the repository and move into the folder:

```bash
git clone https://github.com/destinyarupi/builders-ai-employees.git
cd builders-ai-employees
```

2. Create `.env` from the example:

```bash
cp .env.example .env
```

3. Fill in the three required secrets in `.env` (there are no defaults; the app refuses to start without them):

- `POSTGRES_PASSWORD`: password for the local Postgres container.
- `DASHBOARD_PASSWORD`: at least 12 characters. You type this to sign in.
- `SESSION_SECRET`: at least 32 characters of random text.

Generate random values with OpenSSL:

```bash
openssl rand -hex 32
```

Leave `ANTHROPIC_API_KEY` empty if you want to look around with sample data first.

4. Start Postgres and the app:

```bash
docker compose up -d --build
```

5. Check that the server is healthy:

```bash
curl http://127.0.0.1:3000/health
```

When `"ok": true` appears, open `http://127.0.0.1:3000` in your browser and sign in with `DASHBOARD_PASSWORD`.

## Exploring with sample data

Load clearly marked, made-up sample data for all four employees:

```bash
docker compose exec app npm run sample:load
```

Clear all sample data when you are ready to use the app for real (your own records are untouched):

```bash
docker compose exec app npm run sample:clear
```

## Monthly spending limit

The server checks your monthly spending limit (default `$20`, editable in Settings) before every call to Claude and stops runs when the limit is reached. Because a single in-flight call can finish slightly over the limit, set a hard spending cap in the Anthropic Claude Console as well.

## Hosting behind HTTPS and nightly backups

By default, both direct Node runs (`BIND_HOST=127.0.0.1`) and `compose.yaml` bind to `127.0.0.1:3000` only. To reach the app over the internet, place it behind a reverse proxy with TLS (such as Caddy, Traefik, or Nginx) and set these in `.env`:

```env
PUBLIC_URL=https://team.yourdomain.com
SECURE_COOKIES=true
```

When `SECURE_COOKIES=true`:

- Session cookies carry the `Secure` flag (`__Host-bae`).
- `X-Forwarded-For` is trusted for login rate limiting (when `false`, `X-Forwarded-For` is ignored so local installs cannot spoof IPs).
- Nightly Postgres backups run automatically once every 24 hours whenever `DATA_DIR` is set (`/data/backups/YYYY-MM-DD.dump` in Docker). Each dump is checked with `pg_restore --list` and the last 30 days are kept.

To restore a backup into an empty database with Docker Compose:

```bash
docker compose exec -T postgres pg_restore -U ai_employees -d ai_employees --clean --if-exists --no-owner < 2026-12-27.dump
```

## Running with Node directly (without Docker)

Requires Node 20+ and Postgres 17. Listens on `127.0.0.1:3000` by default unless `BIND_HOST` or `PORT` is set:

```bash
npm install
npm run build
DATABASE_URL="postgres://user:password@localhost:5432/ai_employees" \
DASHBOARD_PASSWORD="replace-with-12-plus-char-password" \
SESSION_SECRET="replace-with-32-plus-char-random-secret" \
DATA_DIR="./data" \
npm start
```

## Running tests

Tests require `TEST_DATABASE_URL` pointing at an empty throwaway Postgres 17 database (the suite drops and recreates the `public` schema):

```bash
npm run typecheck
TEST_DATABASE_URL="postgres://postgres:password@localhost:5432/test_bae" npm test
```

## License and credit

MIT License. See [LICENSE](LICENSE).

Built by Destiny Arupi, [Arupra](https://arupra.ai).
