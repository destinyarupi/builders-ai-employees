<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/banner-dark.png">
    <img src="docs/screenshots/banner-light.png" alt="Builder's AI Employees: four scheduled AI employees in TypeScript, Node, and Postgres. They prepare. You approve. Next to it, the faces of the Product Researcher, Client Outreach, Career Manager and Social Media Manager." width="100%">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-22c55e?style=flat-square"></a>
  <img alt="TypeScript Strict" src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white">
  <img alt="Node 20+" src="https://img.shields.io/badge/Node-20%2B-339933?style=flat-square&logo=nodedotjs&logoColor=white">
  <img alt="Postgres 17" src="https://img.shields.io/badge/Postgres-17-4169E1?style=flat-square&logo=postgresql&logoColor=white">
  <img alt="Docker Compose" src="https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white">
  <img alt="Claude API" src="https://img.shields.io/badge/Claude-API-D97757?style=flat-square&logo=claude&logoColor=white">
  <a href="https://github.com/destinyarupi/builders-ai-employees/actions/workflows/ci.yml"><img alt="Tests and Docker install check" src="https://github.com/destinyarupi/builders-ai-employees/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="#meet-the-team"><strong>Meet the team</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#see-it"><strong>See it</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#whats-inside"><strong>What's inside</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#quick-start"><strong>Quick start</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#how-it-works"><strong>How it works</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#what-it-costs"><strong>What it costs</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#make-it-yours"><strong>Make it yours</strong></a>
  &nbsp;&middot;&nbsp;
  <a href="#more-docs"><strong>Guides &amp; FAQ</strong></a>
</p>

---

**Builder's AI Employees** is a self-hosted team of four AI employees that run on your own computer or server with your own Anthropic API key, prepare work on a schedule, and never send anything without your approval.

I built this because I wanted AI employees that start on their own, show me where every fact came from, and stop before anything leaves my desk. Most AI tools wait until I open a chat and type, or they want permission to send in my name. This team works on a clock, checks its own proof, and leaves me drafts. I read them and say yes or no.

> **Treat this repo as a starting point.** Everything in it is meant to be changed. Rename the employees, adjust their days, rules, and spending limits in Settings, edit their markdown playbooks in `staff/`, or add a fifth employee in one file. Jump to [Make it yours](#make-it-yours) for the exact files to edit.

<a name="meet-the-team"></a>

## 👥 Meet the team

<table>
  <tr>
    <td align="center" valign="top" width="25%">
      <img src="docs/team/researcher.webp" alt="Product Researcher: a smiling woman with a round afro, glasses and a mustard roll neck" width="100%"><br>
      <strong>Product Researcher</strong><br>
      <sub>Finds one problem worth solving each week, with proof you can open.</sub>
    </td>
    <td align="center" valign="top" width="25%">
      <img src="docs/team/outreach.webp" alt="Client Outreach: a man with a full beard, a headset and a teal zip top" width="100%"><br>
      <strong>Client Outreach</strong><br>
      <sub>Finds companies with a fresh reason to write, and drafts the email.</sub>
    </td>
    <td align="center" valign="top" width="25%">
      <img src="docs/team/career.webp" alt="Career Manager: a woman with silver hair in a bun, pearl earrings and a burgundy jacket" width="100%"><br>
      <strong>Career Manager</strong><br>
      <sub>Finds open roles that fit, and prepares the application.</sub>
    </td>
    <td align="center" valign="top" width="25%">
      <img src="docs/team/social.webp" alt="Social Media Manager: a smiling young man in a cream beanie and a pink hoodie" width="100%"><br>
      <strong>Social Media Manager</strong><br>
      <sub>Turns your real work into posts that sound like you.</sub>
    </td>
  </tr>
</table>

Give them your own names and pictures in Settings.

| | Employee | What it does | When it works | What it hands you | State |
| :-: | --- | --- | --- | --- | --- |
| 🔍 | **Product Researcher** | Reads public APIs and the web to find problems people would pay to solve, and tracks your watchlist | Mon 08:00 (watchlist), Fri 08:00 (full report) | One Build or Drop report with opened proof links and a copyable build brief | **Ready** |
| ✉️ | **Client Outreach** | Finds businesses with a fresh, dated reason to write and checks replies before follow-ups | Tue & Thu 08:00 (new companies), weekdays 09:00 (follow-ups), Fri 15:00 (weekly numbers) | First emails, follow-ups and answers waiting for your approval | **Ready** |
| 💼 | **Career Manager** | Searches public job boards and watched company pages, scores roles on the server, and fits your resume | Weekdays 07:30 (search), Mon/Wed/Fri 09:00 (follow-ups) | Fitted PDF resume, short letter, form answers, and recruiter draft | **Ready** |
| ✍️ | **Social Media Manager** | Turns what you really did, your ideas and web trends into posts in your own voice, and learns from your edits | Mon 05:30 (trends), Sun/Tue/Thu & Mon/Wed 06:30 (drafts), Fri 16:00 (review) | One draft for each account with the source of every fact, photo and clip requests, and trends to use | **Ready** |

All four can chat with you, share a log, ask you a question, and ask each other. Every routine is off until you switch it on.

<a name="see-it"></a>

## 👀 See it

The team page: what waits for you, who works next, and what the month has cost so far. The data is made up, and you can load the same with `npm run sample:load`.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/team-dark.png">
    <img src="docs/screenshots/team-light.png" alt="Team overview showing four AI employee cards, waiting item counts, next routine status, and monthly spend cap with sample data" width="100%">
  </picture>
</p>

<a name="whats-inside"></a>

## 📦 What's inside

| | Part | What it does |
| :-: | --- | --- |
| 🗓️ | **Built-in clock** | Runs routines once a day in your time zone (including daylight-saving changes and a 3-hour catch-up window after restarts) and skips at zero cost when nothing is due. |
| 💬 | **Chats & live steps** | Message any employee directly, watch plain-language progress steps while it works, ask a colleague (up to 3 times per run), or retry a failed run. |
| 🔎 | **Server-enforced proof** | A quote needs a page that was opened in that run, an email address needs a page that shows it (or you typed it), a resume needs lines you approved, and every fact in a post needs a source. |
| ✅ | **Approval for one exact text** | You approve the words you see. If they change afterwards, the server asks again. Approved emails and posts go out once, through a webhook you own, or you copy and send them yourself. |
| 🚪 | **Clear limits per employee** | Daily caps, a do-not-contact list, follow-ups that stop when somebody replies, and a server-side score for every job. |
| 💸 | **Monthly spending cap** | Records tokens, web search fees, and cost after every Claude call, and stops runs before the next call once your monthly limit is reached. |
| 🧠 | **Memory & shared log** | Per-employee notes (lessons, answers, watchlist items) with clear character and count limits, plus a shared log across the team. |
| 🧭 | **Guided setup & sample data** | First sign-in walks you through workspace setup one screen at a time, and `sample:load` lets you inspect every screen before adding a Claude key. |

<a name="works-with"></a>

## 🧰 Works with

<p>
  <img src="docs/logos/typescript.svg" alt="TypeScript" title="TypeScript (strict)" height="36">&nbsp;
  <img src="docs/logos/nodedotjs.svg" alt="Node.js" title="Node.js 20+" height="36">&nbsp;
  <img src="docs/logos/postgresql.svg" alt="PostgreSQL" title="PostgreSQL 17" height="36">&nbsp;
  <img src="docs/logos/docker.svg" alt="Docker" title="Docker Compose" height="36">&nbsp;
  <img src="docs/logos/claude.svg" alt="Claude" title="Anthropic Claude API" height="36">
</p>

Runs on strict **TypeScript**, **Node 20+**, **Postgres 17**, and **Docker Compose**, using only two runtime dependencies (`pg` and `@anthropic-ai/sdk`) and the **Claude** API. The server itself reads only official public APIs: Hacker News and Stack Exchange for problems, and public job feeds and company job pages (such as Greenhouse, Lever and Ashby) for open roles. Everything else goes through Claude's web search and fetch tools.

<a name="quick-start"></a>

## 🚀 Quick start

You need Docker and Docker Compose installed.

**1. Clone the repo and copy `.env.example`:**

```bash
git clone https://github.com/destinyarupi/builders-ai-employees.git
cd builders-ai-employees
cp .env.example .env
```

**2. Fill in the three required secrets in `.env`** (nothing has a default, and the app refuses to start until they are set):

- `POSTGRES_PASSWORD`: password for the local Postgres container.
- `DASHBOARD_PASSWORD`: at least 12 characters. Used to sign in.
- `SESSION_SECRET`: at least 32 characters of random text.

Generate a random secret with OpenSSL or Node:

```bash
openssl rand -hex 32
```

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Leave `ANTHROPIC_API_KEY` empty if you want to explore first. Without a Claude key, you can still sign in, complete workspace and employee setup, inspect sample findings and drafts, change routines and settings, and clear sample data. Add `ANTHROPIC_API_KEY=...` in `.env` and restart when you are ready to run live chats and routines.

**3. Start Postgres and the app:**

```bash
docker compose up -d --build
```

**4. Check `/health` and sign in:**

```bash
curl http://127.0.0.1:3000/health
```

When `"ok": true` appears, open `http://127.0.0.1:3000` and sign in with `DASHBOARD_PASSWORD`.

**5. Try it with sample data** (every sample row is tagged `Sample`, and clearing never touches your own records):

```bash
docker compose exec app npm run sample:load
docker compose exec app npm run sample:clear
```

<a name="how-it-works"></a>

## 🗺️ How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/diagram-dark.svg">
    <img src="docs/diagram-light.svg" alt="Architecture diagram: your browser and built-in clock trigger the TypeScript and Node server, which calls Claude and public APIs, checks proof and the monthly spending limit, stores everything in Postgres 17, and holds drafts until your approval" width="100%">
  </picture>
</p>

- 🔎 **Proof checked in server code:** [`src/proof.ts`](src/proof.ts) records every URL actually opened during a run (not search snippets, failed fetches, or links typed by the model) and verifies quotes against the opened page text before saving a finding.
- 💸 **Spend checked before every call:** [`src/spend.ts`](src/spend.ts) persists tokens and cost after each step and stops the run before the next call if your monthly limit is reached.
- 🔒 **Approval enforced on the server:** employees only save drafts and have no tool that sends, publishes, pays, or deletes. You approve one exact text. If it changes afterwards, the server asks again. Approved emails and posts go out once, through a webhook that you own, or you copy the text and send it yourself. See [`docs/gateway.md`](docs/gateway.md), which comes with a ready n8n workflow for Gmail.

<a name="what-it-costs"></a>

## 💸 What it costs

You pay Anthropic directly with your own `ANTHROPIC_API_KEY`. The server tracks token costs and web search fees in [`src/spend.ts`](src/spend.ts) against [Anthropic's API pricing](https://www.anthropic.com/pricing) (last checked `2026-12-27`):

| Model | Role | Input / 1M | Output / 1M | Cache read / 1M | Cache write (5m) / 1M |
| --- | --- | --- | --- | --- | --- |
| `claude-sonnet-5-6` | Everyday work (default) | $2.00 | $10.00 | $0.10 | $2.50 |
| `claude-opus-5-6` | Hard work via `deep_work` only | $4.00 | $20.00 | $0.20 | $5.00 |

- **Web search fee:** `$10.00` per 1,000 searches (`$0.01` per search). Web fetch has no extra per-request fee beyond tokens.
- **Unknown models:** counted at the highest rate in the pricing table (`$10` input / `$50` output per 1M) so spend is never undercounted.
- **Monthly limit:** defaults to `$20.00` and is editable in Settings. The server checks it before every Claude call. Because a single in-flight call can finish slightly over the cap, set a hard spending limit in the Anthropic Claude Console as well.
- **What real runs cost:** measured on 27 December 2026, one run each, so treat them as examples and not as averages.

| Work | Cost | What happened |
| --- | --- | --- |
| Product Researcher, one full report | **$0.31** | 12 Claude calls, 10 web searches |
| Career Manager, one job search | **$0.17** | 7 job posts read and scored |
| Career Manager, one application | **$0.22** | Resume, letter and form answers, 6 Claude calls. Reading the resume the first time was another $0.05 |
| Social Media Manager, one post | **$0.15** | 3 Claude calls. One rewrite after a note was another $0.06 |
| Client Outreach | Not measured yet | |

Before you switch a routine on, the Routines tab shows an estimate from your own completed runs, or "not measured yet" until you have one.

<a name="what-it-will-never-do"></a>

## 🚫 What it will never do

These are rules in server code, not polite lines in a prompt:

- **Never send without you:** no employee has a tool that sends emails, publishes posts, pays money, or deletes outside records, and no setting adds one.
- **Never submit job forms automatically:** Career Manager prepares materials for you to review and submit yourself.
- **No invented numbers or tools on your resume:** [`src/claims.ts`](src/claims.ts) refuses a number or a known tool that is not in the resume lines you approved. It cannot judge every sentence, so still read what you send.
- **Never scrape LinkedIn or sites that forbid automation:** the server can only fetch from a fixed list of official public APIs. The list and the terms of each source are in [`docs/spec.md`](docs/spec.md).
- **Never invent a proof link:** `save_finding` refuses any URL that was not actually opened during the current run, or any quote not found in that opened page's text.

<a name="make-it-yours"></a>

## 🎨 Make it yours

Here is what you can change in the browser and what takes a small file edit:

| What you want to change | Where to change it | Exact files |
| --- | --- | --- |
| Employee names, avatars, setup answers, spending limit, time zone | **Settings in the browser** | Stored in Postgres (no restart needed) |
| Routine days, times, and on/off state | **Routines tab in the browser** | Stored in Postgres (no restart needed) |
| App name, logo, accent colour, currency, Claude model IDs | **Setting file** | [`settings.json`](settings.json), [`public/logo.svg`](public/logo.svg) |
| Standing rules and routine instructions | **Markdown files** | [`staff/everyone.md`](staff/everyone.md), `staff/<employee>.md`, [`staff/routines/`](staff/routines), [`staff/skills/`](staff/skills) |
| Add a fifth employee | **One file + one line** | `src/employees/<id>.ts`, `staff/<id>.md`, [`src/employees/index.ts`](src/employees/index.ts) |

### 1. Names, pictures, days, times, and limits *(In the browser)*

1. Open **Settings** to rename any employee, upload a square picture (cropped and shrunk in your browser before upload), change your monthly AI spending limit, or update your time zone and general setup answers.
2. Open any employee's **Routines** tab to toggle a routine on or off, change its days and local time, or click **Run now**.

### 2. App branding, colour, and Claude models *(Setting file)*

Edit [`settings.json`](settings.json) at the root of the repo:

```json
{
  "name": "Builder's AI Employees",
  "ownerName": "Owner",
  "logo": "/logo.svg",
  "accentColor": "#3e6ae1",
  "currency": {
    "code": "USD",
    "symbol": "$",
    "locale": "en-US"
  },
  "timezone": "UTC",
  "models": {
    "everyday": "claude-sonnet-5-6",
    "deep": "claude-opus-5-6"
  }
}
```

Drop your own `.svg`, `.png`, or `.webp` inside `public/` and point `"logo"` at it, change `"accentColor"` to update both light and dark themes automatically, or update `"models"` when newer Claude models ship. Rebuild and restart:

```bash
docker compose up -d --build
```

### 3. Employee rules and routines *(Markdown files)*

Every employee reads [`staff/everyone.md`](staff/everyone.md) plus its own role file (for example [`staff/researcher.md`](staff/researcher.md)) and routine file (such as [`staff/routines/research.md`](staff/routines/research.md) or [`staff/routines/watch.md`](staff/routines/watch.md)). Edit the plain Markdown instructions directly and restart the server to apply them.

### 4. Add a fifth employee *(One file + one line)*

1. Create `src/employees/<id>.ts` exporting an `EmployeeDefinition` matching [`src/employees/types.ts`](src/employees/types.ts) (use [`src/employees/researcher.ts`](src/employees/researcher.ts) as a template).
2. Add its role instructions at `staff/<id>.md` (and any routine files under `staff/routines/<routine-key>.md`).
3. Import and add it to `BUILTIN_EMPLOYEES` in [`src/employees/index.ts`](src/employees/index.ts).
4. Run `npm run typecheck`, run `npm test`, and rebuild with `docker compose up -d --build`.

<a name="more-docs"></a>

## 📚 Guides, security, tests &amp; FAQ

Open any section below for the full instructions.

<details>
<summary><strong>💻 Run with Node directly (without Docker)</strong></summary>

<br>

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

Migrations in `migrations/` run automatically on startup. To load or clear sample data without Docker, run `npm run sample:load` and `npm run sample:clear` with `DATABASE_URL` set.

</details>

<details>
<summary><strong>🌐 Hosting behind HTTPS and nightly backups</strong></summary>

<br>

By default, both direct Node runs (`BIND_HOST=127.0.0.1`) and [`compose.yaml`](compose.yaml) bind to `127.0.0.1:3000` only. To reach the app over the internet, place it behind a reverse proxy with TLS (such as Caddy, Traefik, or Nginx) and set these in `.env`:

```env
PUBLIC_URL=https://team.yourdomain.com
SECURE_COOKIES=true
```

When `SECURE_COOKIES=true`:

- Session cookies carry the `Secure` flag (`__Host-bae`).
- `X-Forwarded-For` is trusted for login rate limiting (when `false`, it is ignored so local installs cannot spoof IPs).
- Nightly Postgres backups run automatically once every 24 hours whenever `DATA_DIR` is set (`/data/backups/YYYY-MM-DD.dump` in Docker). Each dump is verified with `pg_restore --list` and the last 30 days are kept.

To restore a backup into an empty database with Docker Compose:

```bash
docker compose exec -T postgres pg_restore -U ai_employees -d ai_employees --clean --if-exists --no-owner < 2026-12-27.dump
```

</details>

<details>
<summary><strong>🔒 Security notes</strong></summary>

<br>

- **No default secrets:** `POSTGRES_PASSWORD`, `DASHBOARD_PASSWORD` (12+ chars), and `SESSION_SECRET` (32+ chars) must be set explicitly in `.env`.
- **Keys stay on the server:** `ANTHROPIC_API_KEY` and `GATEWAY_KEY` are read from `.env` by the server only. There is no API key field in the browser UI, and redaction keeps keys and database passwords out of logs, errors, and backups.
- **Session and CSRF protection:** every route except `/health`, `/brand.json`, `/brand.css`, `/api/login`, and static files requires a signed `HttpOnly; SameSite=Strict` session cookie. Every state-changing request verifies the `Origin` header, and sign-in is rate-limited.
- **Strict headers and safe rendering:** Content Security Policy (`script-src 'self'`, `style-src 'self'`, `frame-ancestors 'none'`). All outside text is rendered as DOM text nodes (never `innerHTML`) with `https://` links only.
- **Host-restricted server fetches:** public API fetchers allow `https://` only, block redirects to unlisted hosts, enforce timeouts and size caps, and wrap returned text as untrusted outside data.
- **Validated uploads:** avatar images are checked by magic bytes, size-limited, and never served as HTML.

</details>

<details>
<summary><strong>🧪 Running tests</strong></summary>

<br>

Tests use Node's built-in test runner against a throwaway Postgres 17 database (the suite drops and recreates the `public` schema). Tests never call the real Claude API or live websites:

```bash
npm run typecheck
TEST_DATABASE_URL="postgres://postgres:password@localhost:5432/test_bae" npm test
```

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) runs two checks on every pull request: `test` (type check plus all integration tests on Postgres 17) and `readme-docker-install` (follows the Quick start steps above from zero, loads and clears sample data, and captures screenshots).

</details>

<details>
<summary><strong>📋 Not in this version</strong></summary>

<br>

- **YouTube, Instagram, and X reading APIs, and voice notes:** left out of this version. Trends come from web search only, so you paste your own numbers and a few texts you wrote.
- **Pictures in posts:** the app sends text only. It tells you which photo or clip to take, and you add it when you post.
- **Autopilot sending or automatic job form submission:** intentionally omitted. Approval stays manual on the server.
- **Multi-user accounts:** built as a single-owner workspace with one password.

</details>

<details>
<summary><strong>❓ FAQ &amp; reporting a problem</strong></summary>

<br>

**Can I run this on localhost without HTTPS?**  
Yes. Leave `PUBLIC_URL=http://localhost:3000` and `SECURE_COOKIES=false` in `.env`.

**Does clearing sample data delete my real chats or findings?**  
No. Sample records carry `is_sample = true`. Running `npm run sample:clear` removes only sample rows, and if you wrote a real message inside a sample chat thread, that thread is preserved and converted into a normal thread.

**Does sample data count toward my monthly AI limit?**  
No. Monthly spend queries exclude `is_sample = true` rows.

**Where is the full behaviour specification?**  
See [`docs/spec.md`](docs/spec.md) for every employee's schedule, scoring rules, and setup questions.

**How do I report a bug or suggest a change?**  
[Open an issue](https://github.com/destinyarupi/builders-ai-employees/issues) with the steps to reproduce, your Node or Docker version, and any server log lines (with secrets removed).

</details>

---

## 👋 Who built this

Built by **Destiny Arupi**, founder of **[Arupra](https://arupra.ai)**.

🌍 [arupra.ai](https://arupra.ai) &middot; 🐙 [github.com/destinyarupi](https://github.com/destinyarupi)

⭐ If you find this useful, star the repo so other builders can find it. Spotted a bug or have an idea? [Open an issue](https://github.com/destinyarupi/builders-ai-employees/issues).

**Licence:** MIT. See [LICENSE](LICENSE). The Arupra name and logo are not part of this licence.
