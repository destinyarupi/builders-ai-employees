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

## Hosting behind HTTPS

By default, `compose.yaml` publishes port `3000` on `127.0.0.1` only. To reach the app over the internet, place it behind a reverse proxy with TLS (such as Caddy, Traefik, or Nginx) and set these in `.env`:

```env
PUBLIC_URL=https://team.yourdomain.com
SECURE_COOKIES=true
```

## Running with Node directly (without Docker)

Requires Node 20+ and Postgres 17:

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
