// Product Researcher domain tools, owner idea queue, duplicate title checks,
// decision actions (Build it / Later / No), and copyable build brief formatting.
import type { CustomToolSpec } from './claude';
import * as db from './db';
import { HttpError } from './http';
import {
  enforceBuildVerdictBar,
  parseOwnerResearchLimits,
  type ProofInput,
  type ProofTracker,
  type VerifiedProofItem,
} from './proof';
import * as settings from './settings';
import {
  ALL_FORUM_SOURCES,
  readLowStarAppReviews,
  searchForums,
  type ForumSourceKey,
} from './sources';

export interface ResearchToolContext {
  proof: ProofTracker;
  markOutsideText: (source: string, content: string) => string;
}

export interface ResearchToolHandler {
  spec: CustomToolSpec;
  doing: (input: Record<string, unknown>) => string;
  run: (input: Record<string, unknown>, ctx: ResearchToolContext) => Promise<string>;
}

export interface OwnerIdeaItem {
  source: 'setup' | 'queue';
  queueId?: number;
  idea: string;
}

function normalizeTitleTokens(title: string): Set<string> {
  const stop = new Set(['for', 'and', 'the', 'with', 'that', 'from', 'into', 'your', 'tool', 'app', 'small', 'auto', 'automated']);
  const tokens = title
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stop.has(w));
  return new Set(tokens);
}

export function titleSimilarity(a: string, b: string): number {
  const sa = normalizeTitleTokens(a);
  const sb = normalizeTitleTokens(b);
  if (sa.size === 0 || sb.size === 0) return 0;
  let inter = 0;
  for (const t of sa) {
    if (sb.has(t)) inter++;
  }
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

export async function getNextOwnerIdea(): Promise<OwnerIdeaItem | null> {
  // 1. Check the setup question "first_idea" first, and use it only once.
  const [firstIdea, alreadyUsed] = await Promise.all([
    settings.get('emp.researcher.q.first_idea'),
    settings.get('emp.researcher.first_idea_used'),
  ]);
  if (firstIdea && firstIdea.trim() && alreadyUsed !== 'true') {
    return { source: 'setup', idea: firstIdea.trim() };
  }

  // 2. Otherwise take the oldest queued idea from the "Research my idea" box.
  const queued = await db.query<{ id: number; idea: string }>(
    "SELECT id, idea FROM research_ideas WHERE status = 'queued' AND is_sample = false ORDER BY id ASC LIMIT 1",
  );
  if (queued.rows[0]) {
    return { source: 'queue', queueId: queued.rows[0].id, idea: queued.rows[0].idea };
  }
  return null;
}

export async function markOwnerIdeaUsed(item: OwnerIdeaItem, findingId: number): Promise<void> {
  if (item.source === 'setup') {
    await settings.put('emp.researcher.first_idea_used', 'true');
  } else if (item.queueId) {
    await db.query(
      "UPDATE research_ideas SET status = 'used', finding_id = $2, used_at = now() WHERE id = $1 AND status = 'queued'",
      [item.queueId, findingId],
    );
  }
}

export async function addOwnerIdea(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const idea = typeof body.idea === 'string' ? body.idea.trim() : '';
  if (!idea || idea.length < 5) {
    throw new HttpError(400, 'Describe your idea in at least 5 characters.');
  }
  if (idea.length > 2000) {
    throw new HttpError(400, 'Idea must be 2000 characters or shorter.');
  }
  const openCount = await db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM research_ideas WHERE status = 'queued' AND is_sample = false",
  );
  if ((openCount.rows[0]?.n || 0) >= 10) {
    throw new HttpError(409, 'You already have 10 queued ideas waiting for research. Wait for one to run or delete one first.');
  }
  const { rows } = await db.query(
    "INSERT INTO research_ideas (idea, status, is_sample) VALUES ($1, 'queued', false) RETURNING *",
    [idea],
  );
  return rows[0];
}

export async function deleteOwnerIdea(ideaId: string): Promise<void> {
  const id = Number(ideaId);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(404, 'Idea not found.');
  const res = await db.query('DELETE FROM research_ideas WHERE id = $1', [id]);
  if (!res.rowCount) throw new HttpError(404, 'Idea not found.');
}

export async function listOwnerIdeas(): Promise<Array<Record<string, unknown>>> {
  const { rows } = await db.query(
    "SELECT * FROM research_ideas WHERE status = 'queued' ORDER BY id ASC LIMIT 20",
  );
  return rows;
}

export async function watchlistCount(): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM employee_notes WHERE employee = 'researcher' AND kind = 'watch' AND is_sample = false",
  );
  return rows[0]?.n || 0;
}

export function formatBuildBrief(item: Record<string, unknown>): string {
  const proof = Array.isArray(item.proof)
    ? (item.proof as Array<{ url?: string; quote?: string; who?: string; opened_at?: string; note?: string }>)
    : [];
  const lines: string[] = [
    `# Build Brief: ${String(item.title || 'Untitled finding')}`,
    '',
    '## 1. The problem',
    item.who ? `- Who has it: ${String(item.who)}` : '',
    item.problem ? `- Problem: ${String(item.problem)}` : '',
    item.how_often ? `- How often: ${String(item.how_often)}` : '',
    item.cost_to_them ? `- Cost to them: ${String(item.cost_to_them)}` : '',
    item.example ? `- Real example: ${String(item.example)}` : '',
    item.case_against ? `- Case against it: ${String(item.case_against)}` : '',
    '',
    '## 2. Proof (opened sources)',
    ...(proof.length
      ? proof.map((p) => {
          const who = p.who ? ` (${p.who})` : '';
          const quote = p.quote ? ` "${p.quote}"` : '';
          const note = p.note ? ` [${p.note}]` : '';
          return `- ${String(p.url || '')}${who}:${quote}${note}`;
        })
      : ['- No proof links recorded.']),
    '',
    '## 3. Money and rivals',
    item.pay_today ? `- Who pays today: ${String(item.pay_today)}` : '',
    item.rivals ? `- Existing tools and gaps: ${String(item.rivals)}` : '',
    item.pricing ? `- Starting price: ${String(item.pricing)}` : '',
    '',
    '## 4. How to build version 1',
    item.v1_days ? `- Target build time: ${String(item.v1_days)} days` : '',
    item.monthly_cost !== undefined && item.monthly_cost !== null
      ? `- Estimated running cost before first customer: $${Number(item.monthly_cost).toFixed(2)}/month`
      : '',
    item.build_scope ? `\n### Version 1 scope\n${String(item.build_scope)}` : '',
    item.build_stack ? `\n### Stack and costs\n${String(item.build_stack)}` : '',
    item.build_steps ? `\n### Build steps\n${String(item.build_steps)}` : '',
    item.build_by_owner ? `\n### Owner-only tasks\n${String(item.build_by_owner)}` : '',
    '',
    '## 5. How to launch it',
    item.launch_where ? `- Where to publish: ${String(item.launch_where)}` : '',
    item.launch_posts ? `- Post ideas:\n${String(item.launch_posts)}` : '',
  ];
  return lines.filter((l, idx, arr) => !(l === '' && arr[idx - 1] === '')).join('\n').trim();
}

export async function decideFinding(
  findingId: string,
  body: Record<string, unknown>,
): Promise<{ finding: Record<string, unknown>; build_brief: string | null }> {
  const id = Number(findingId);
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(404, 'Finding not found.');
  const decision = typeof body.decision === 'string' ? body.decision.trim().toLowerCase() : '';
  if (decision !== 'build' && decision !== 'later' && decision !== 'no') {
    throw new HttpError(400, 'decision must be one of: build, later, no.');
  }
  const { rows } = await db.query<Record<string, unknown>>(
    'UPDATE research SET status = $2, updated_at = now() WHERE id = $1 RETURNING *',
    [id, decision],
  );
  const finding = rows[0];
  if (!finding) throw new HttpError(404, 'Finding not found.');
  return {
    finding,
    build_brief: decision === 'build' ? formatBuildBrief(finding) : null,
  };
}

function optText(val: unknown, field: string, max: number): string | null {
  if (val === undefined || val === null || val === '') return null;
  if (typeof val !== 'string') throw new HttpError(400, `${field} must be text.`);
  const trimmed = val.trim();
  if (trimmed.length > max) throw new HttpError(400, `${field} must be ${max} characters or shorter.`);
  return trimmed || null;
}

function reqText(val: unknown, field: string, max: number): string {
  const text = optText(val, field, max);
  if (!text) throw new HttpError(400, `${field} is required.`);
  return text;
}

export function buildResearcherTools(): Record<string, ResearchToolHandler> {
  return {
    search_forums: {
      spec: {
        name: 'search_forums',
        description:
          'Search public forums (Hacker News, n8n Community, OpenAI Developer Community, Stack Exchange Software Recommendations) for real user complaints and software requests. Every returned post counts as opened proof.',
        input_schema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Short search phrase, 2 to 6 words.' },
            sources: {
              type: 'array',
              items: { type: 'string', enum: [...ALL_FORUM_SOURCES] },
              description: 'Optional subset of sources to search. Omit to search all four.',
            },
          },
          required: ['query'],
          additionalProperties: false,
        },
      },
      doing: (input) => {
        const q = typeof input.query === 'string' ? input.query.trim().slice(0, 60) : '';
        return q ? `Searching public forums for "${q}"` : 'Searching public forums';
      },
      run: async (input, ctx) => {
        const query = reqText(input.query, 'query', 160);
        let chosen: ForumSourceKey[] = [...ALL_FORUM_SOURCES];
        if (input.sources !== undefined) {
          if (!Array.isArray(input.sources)) throw new HttpError(400, 'sources must be an array.');
          chosen = input.sources
            .filter((s): s is ForumSourceKey => typeof s === 'string' && (ALL_FORUM_SOURCES as readonly string[]).includes(s));
          if (!chosen.length) {
            throw new HttpError(400, `sources must contain at least one of: ${ALL_FORUM_SOURCES.join(', ')}.`);
          }
        }

        const outcomes = await searchForums(query, chosen);
        const sections: string[] = [];
        const failedNames: string[] = [];

        for (const out of outcomes) {
          if (!out.ok) {
            failedNames.push(`${out.label} (${out.error || 'unavailable'})`);
            sections.push(`## ${out.label}\n[SOURCE UNAVAILABLE: ${out.error || 'could not be reached'}]`);
            continue;
          }
          if (!out.posts.length) {
            sections.push(`## ${out.label}\nNo matching posts found.`);
            continue;
          }
          const lines: string[] = [`## ${out.label} (${out.posts.length} posts)`];
          for (const p of out.posts) {
            ctx.proof.recordOpened(p.url, `${p.author}: ${p.text}`, `source:${out.source}`);
            lines.push(
              `- URL: ${p.url}\n  Author: ${p.author}${p.createdAt ? ` | Date: ${p.createdAt.slice(0, 10)}` : ''}\n  Text: ${p.text}`,
            );
          }
          sections.push(lines.join('\n'));
        }

        const note = failedNames.length
          ? `Note: ${failedNames.length} source(s) were unavailable: ${failedNames.join('; ')}. Mention missing sources in your note to the owner and continue with the other sources.\n\n`
          : '';
        return ctx.markOutsideText('public forums', note + sections.join('\n\n'));
      },
    },

    read_app_reviews: {
      spec: {
        name: 'read_app_reviews',
        description:
          'Search Apple App Store apps and read recent 1 to 3 star customer reviews. Every returned review counts as opened proof.',
        input_schema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'App name or category to search if app_id is not known.' },
            app_id: { type: 'string', description: 'Optional numeric Apple App Store ID.' },
            country: { type: 'string', description: 'Two-letter storefront code (default "us").' },
          },
          required: [],
          additionalProperties: false,
        },
      },
      doing: (input) => {
        const q = typeof input.query === 'string' ? input.query.trim().slice(0, 50) : typeof input.app_id === 'string' ? input.app_id : '';
        return q ? `Reading low-star app reviews for "${q}"` : 'Reading low-star app reviews';
      },
      run: async (input, ctx) => {
        const query = optText(input.query, 'query', 120) || undefined;
        const appId = optText(input.app_id, 'app_id', 20) || undefined;
        const country = optText(input.country, 'country', 5) || 'us';
        if (!query && !appId) {
          throw new HttpError(400, 'Provide either query or app_id.');
        }
        const res = await readLowStarAppReviews({ query, appId, country, maxStars: 3, limit: 12 });
        if (!res.reviews.length) {
          return ctx.markOutsideText(
            'App Store reviews',
            `No 1 to 3 star reviews found for ${res.appName || query || appId} (${res.country}).`,
          );
        }
        const lines = [`App: ${res.appName} (ID ${res.appId}, storefront ${res.country})`];
        for (const r of res.reviews) {
          const text = `${r.title ? `${r.title} - ` : ''}${r.body}`;
          ctx.proof.recordOpened(r.url, `${r.author}: ${text}`, 'source:appstore');
          lines.push(
            `- URL: ${r.url}\n  Author: ${r.author} | Rating: ${r.rating}/5${r.updatedAt ? ` | Date: ${r.updatedAt.slice(0, 10)}` : ''}\n  Review: ${text}`,
          );
        }
        return ctx.markOutsideText('App Store reviews', lines.join('\n'));
      },
    },

    list_findings: {
      spec: {
        name: 'list_findings',
        description:
          'List all earlier product research findings (including dropped ideas) and check if the owner queued an idea to research first.',
        input_schema: {
          type: 'object',
          properties: {
            include_dropped: { type: 'boolean', description: 'Include dropped ideas (default true).' },
          },
          required: [],
          additionalProperties: false,
        },
      },
      doing: () => 'Reading earlier findings',
      run: async (input) => {
        const includeDropped = input.include_dropped !== false;
        const [findingsRes, ownerIdea] = await Promise.all([
          db.query<{
            id: number;
            title: string;
            verdict: string | null;
            status: string;
            verdict_why: string | null;
            created_at: string;
          }>(
            `SELECT id, title, verdict, status, verdict_why, created_at
             FROM research
             WHERE is_sample = false ${includeDropped ? '' : "AND status != 'dropped'"}
             ORDER BY id DESC
             LIMIT 60`,
          ),
          getNextOwnerIdea(),
        ]);

        const parts: string[] = [];
        if (ownerIdea) {
          parts.push(
            `Queued owner idea to research FIRST (use once): "${ownerIdea.idea}" (source: ${ownerIdea.source}).`,
          );
        } else {
          parts.push('No owner idea queued. Pick a fresh problem from public sources.');
        }

        if (!findingsRes.rows.length) {
          parts.push('Earlier findings: none yet.');
        } else {
          parts.push(
            'Earlier findings (never repeat these ideas):\n' +
              findingsRes.rows
                .map(
                  (f) =>
                    `- [#${f.id}] ${f.title} | verdict=${f.verdict || 'pending'} | status=${f.status}${f.verdict_why ? ` | why: ${f.verdict_why}` : ''}`,
                )
                .join('\n'),
          );
        }
        return parts.join('\n\n');
      },
    },

    save_finding: {
      spec: {
        name: 'save_finding',
        description:
          'Save a researched product finding with verdict "build" or "drop". Every proof link must have been opened in this run and every quote must appear in the opened page text. A "build" verdict enforces two different people on two different opened pages, paying signal, v1_days within owner limit, and monthly_cost within owner limit.',
        input_schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            verdict: { type: 'string', enum: ['build', 'drop'] },
            verdict_why: { type: 'string', description: 'One concise line explaining why build or drop.' },
            uses_owner_idea: { type: 'boolean', description: 'Set true if this finding researched the queued owner idea.' },
            who: { type: 'string' },
            problem: { type: 'string' },
            how_often: { type: 'string' },
            cost_to_them: { type: 'string' },
            example: { type: 'string' },
            case_against: { type: 'string' },
            proof: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  url: { type: 'string' },
                  quote: { type: 'string' },
                  who: { type: 'string' },
                  note: { type: 'string' },
                },
                required: ['url', 'quote', 'who'],
              },
            },
            pay_today: { type: 'string' },
            rivals: { type: 'string' },
            pricing: { type: 'string' },
            v1_days: { type: 'integer', description: 'Estimated days to build version 1.' },
            monthly_cost: { type: 'number', description: 'Estimated USD/month running cost before the first paying customer.' },
            build_scope: { type: 'string' },
            build_stack: { type: 'string' },
            build_steps: { type: 'string' },
            build_by_owner: { type: 'string' },
            launch_where: { type: 'string' },
            launch_posts: { type: 'string' },
            notes: { type: 'string' },
          },
          required: ['title', 'verdict', 'verdict_why'],
          additionalProperties: false,
        },
      },
      doing: (input) => {
        const verdict = input.verdict === 'build' ? 'build report' : 'drop note';
        return `Saving ${verdict}`;
      },
      run: async (input, ctx) => {
        const title = reqText(input.title, 'title', 200);
        const verdict = input.verdict === 'build' || input.verdict === 'drop' ? input.verdict : null;
        if (!verdict) throw new HttpError(400, 'verdict must be "build" or "drop".');
        const verdictWhy = reqText(input.verdict_why, 'verdict_why', 600);

        // Check existing findings for exact duplicates or very similar titles.
        const existing = await db.query<{ id: number; title: string; verdict: string | null }>(
          'SELECT id, title, verdict FROM research WHERE is_sample = false',
        );
        let similarWarning = '';
        for (const row of existing.rows) {
          if (row.title.trim().toLowerCase() === title.toLowerCase()) {
            throw new HttpError(
              409,
              `An idea titled "${row.title}" (#${row.id}) already exists. Do not bring the same idea twice; look for a different problem.`,
            );
          }
          const sim = titleSimilarity(title, row.title);
          if (sim >= 0.75) {
            throw new HttpError(
              409,
              `This title is too close to existing finding #${row.id} ("${row.title}"). Pick a different problem instead of repeating an old one.`,
            );
          }
          if (sim >= 0.5 && !similarWarning) {
            similarWarning = ` Warning: this title resembles earlier finding #${row.id} ("${row.title}").`;
          }
        }

        // Verify every supplied proof item against opened pages of THIS run.
        let verifiedProof: VerifiedProofItem[] = [];
        if (input.proof !== undefined) {
          if (!Array.isArray(input.proof)) throw new HttpError(400, 'proof must be an array.');
          verifiedProof = ctx.proof.verifyProofItems(input.proof as ProofInput[]);
        }

        const snap = await settings.getSnapshot();
        const profile = snap.employees.find((e) => e.id === 'researcher');
        const limits = parseOwnerResearchLimits(profile?.answers || {});

        const who = optText(input.who, 'who', 500);
        const problem = optText(input.problem, 'problem', 2500);
        const howOften = optText(input.how_often, 'how_often', 400);
        const costToThem = optText(input.cost_to_them, 'cost_to_them', 600);
        const example = optText(input.example, 'example', 1200);
        const caseAgainst = optText(input.case_against, 'case_against', 2000);
        const payToday = optText(input.pay_today, 'pay_today', 1200);
        const rivals = optText(input.rivals, 'rivals', 2000);
        const pricing = optText(input.pricing, 'pricing', 600);
        const buildScope = optText(input.build_scope, 'build_scope', 2500);
        const buildStack = optText(input.build_stack, 'build_stack', 2000);
        const buildSteps = optText(input.build_steps, 'build_steps', 3500);
        const buildByOwner = optText(input.build_by_owner, 'build_by_owner', 1500);
        const launchWhere = optText(input.launch_where, 'launch_where', 1200);
        const launchPosts = optText(input.launch_posts, 'launch_posts', 2000);
        const notes = optText(input.notes, 'notes', 2000);

        const v1Days = input.v1_days !== undefined && input.v1_days !== null ? Number(input.v1_days) : null;
        const monthlyCost =
          input.monthly_cost !== undefined && input.monthly_cost !== null ? Number(input.monthly_cost) : null;

        if (v1Days !== null && (!Number.isInteger(v1Days) || v1Days < 1 || v1Days > 365)) {
          throw new HttpError(400, 'v1_days must be a whole number of days from 1 to 365.');
        }
        if (monthlyCost !== null && (!Number.isFinite(monthlyCost) || monthlyCost < 0 || monthlyCost > 100000)) {
          throw new HttpError(400, 'monthly_cost must be a number of USD/month (0 or higher).');
        }

        if (verdict === 'build') {
          enforceBuildVerdictBar(
            verifiedProof,
            {
              pay_today: payToday || '',
              v1_days: v1Days ?? NaN,
              monthly_cost: monthlyCost ?? NaN,
            },
            limits,
          );
          if (!who || !problem || !caseAgainst || !rivals || !pricing || !buildScope || !buildStack || !buildSteps || !launchWhere) {
            throw new HttpError(
              400,
              'A "build" report requires all five parts: who, problem, case_against, pay_today, rivals, pricing, build_scope, build_stack, build_steps, and launch_where.',
            );
          }
        }

        const status = verdict === 'build' ? 'new' : 'dropped';
        const nextOwnerIdea = await getNextOwnerIdea();
        const usedOwnerIdea = Boolean(
          nextOwnerIdea &&
            (input.uses_owner_idea === true ||
              titleSimilarity(title, nextOwnerIdea.idea) >= 0.35),
        );

        const { rows } = await db.query<{ id: number }>(
          `INSERT INTO research (
             title, who, problem, how_often, cost_to_them, example, case_against,
             proof, pay_today, rivals, pricing, v1_days, monthly_cost,
             build_scope, build_stack, build_steps, build_by_owner,
             launch_where, launch_posts, verdict, verdict_why, status, notes, owner_idea, is_sample
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,false
           )
           RETURNING id`,
          [
            title,
            who,
            problem,
            howOften,
            costToThem,
            example,
            caseAgainst,
            JSON.stringify(verifiedProof),
            payToday,
            rivals,
            pricing,
            v1Days,
            monthlyCost,
            buildScope,
            buildStack,
            buildSteps,
            buildByOwner,
            launchWhere,
            launchPosts,
            verdict,
            verdictWhy,
            status,
            notes,
            usedOwnerIdea,
          ],
        );

        const newId = rows[0].id;
        if (usedOwnerIdea && nextOwnerIdea) {
          await markOwnerIdeaUsed(nextOwnerIdea, newId);
        }

        return `Saved finding #${newId} ("${title}") with verdict "${verdict}" and ${verifiedProof.length} verified proof link(s).${similarWarning}`;
      },
    },

    update_finding: {
      spec: {
        name: 'update_finding',
        description:
          'Update an existing finding after a watchlist check (price changes, new features, fresh bad reviews, or a new rival). Any new proof links must be opened in this run.',
        input_schema: {
          type: 'object',
          properties: {
            id: { type: 'integer', description: 'Existing finding ID to update.' },
            watchlist_note: { type: 'string', description: 'What changed since last time.' },
            pricing: { type: 'string' },
            rivals: { type: 'string' },
            case_against: { type: 'string' },
            verdict: { type: 'string', enum: ['build', 'drop'] },
            verdict_why: { type: 'string' },
            new_proof: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  url: { type: 'string' },
                  quote: { type: 'string' },
                  who: { type: 'string' },
                  note: { type: 'string' },
                },
                required: ['url', 'quote', 'who'],
              },
            },
          },
          required: ['id', 'watchlist_note'],
          additionalProperties: false,
        },
      },
      doing: (input) => `Updating finding #${String(input.id || '')}`,
      run: async (input, ctx) => {
        const id = Number(input.id);
        if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'id must be a positive finding ID.');
        const watchNote = reqText(input.watchlist_note, 'watchlist_note', 1500);

        const existingRes = await db.query<{
          id: number;
          title: string;
          proof: VerifiedProofItem[];
          watchlist_notes: string | null;
          pay_today: string | null;
          v1_days: number | null;
          monthly_cost: number | null;
        }>('SELECT id, title, proof, watchlist_notes, pay_today, v1_days, monthly_cost FROM research WHERE id = $1 AND is_sample = false', [id]);
        const row = existingRes.rows[0];
        if (!row) throw new HttpError(404, `Finding #${id} not found.`);

        let addedProof: VerifiedProofItem[] = [];
        if (input.new_proof !== undefined) {
          if (!Array.isArray(input.new_proof)) throw new HttpError(400, 'new_proof must be an array.');
          addedProof = ctx.proof.verifyProofItems(input.new_proof as ProofInput[]);
        }

        const combinedProof = [...(Array.isArray(row.proof) ? row.proof : []), ...addedProof];
        const newVerdict = input.verdict === 'build' || input.verdict === 'drop' ? input.verdict : null;
        if (newVerdict === 'build') {
          const snap = await settings.getSnapshot();
          const profile = snap.employees.find((e) => e.id === 'researcher');
          const limits = parseOwnerResearchLimits(profile?.answers || {});
          enforceBuildVerdictBar(
            combinedProof,
            {
              pay_today: row.pay_today || '',
              v1_days: row.v1_days ?? NaN,
              monthly_cost: row.monthly_cost ?? NaN,
            },
            limits,
          );
        }

        const stamp = new Date().toISOString().slice(0, 10);
        const mergedWatchNotes = [row.watchlist_notes, `[${stamp}] ${watchNote}`].filter(Boolean).join('\n');

        const sets: string[] = ['watchlist_notes = $2', 'proof = $3::jsonb', 'updated_at = now()'];
        const params: unknown[] = [id, mergedWatchNotes, JSON.stringify(combinedProof)];

        const pricing = optText(input.pricing, 'pricing', 600);
        if (pricing) {
          params.push(pricing);
          sets.push(`pricing = $${params.length}`);
        }
        const rivals = optText(input.rivals, 'rivals', 2000);
        if (rivals) {
          params.push(rivals);
          sets.push(`rivals = $${params.length}`);
        }
        const caseAgainst = optText(input.case_against, 'case_against', 2000);
        if (caseAgainst) {
          params.push(caseAgainst);
          sets.push(`case_against = $${params.length}`);
        }
        if (newVerdict) {
          params.push(newVerdict);
          sets.push(`verdict = $${params.length}`);
          if (newVerdict === 'drop') {
            sets.push("status = 'dropped'");
          }
        }
        const verdictWhy = optText(input.verdict_why, 'verdict_why', 600);
        if (verdictWhy) {
          params.push(verdictWhy);
          sets.push(`verdict_why = $${params.length}`);
        }

        await db.query(`UPDATE research SET ${sets.join(', ')} WHERE id = $1`, params);
        return `Updated finding #${id} ("${row.title}") with watchlist note${addedProof.length ? ` and ${addedProof.length} verified proof link(s)` : ''}.`;
      },
    },
  };
}
