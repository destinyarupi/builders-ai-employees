// Product Researcher domain tools, owner idea queue (tied to the run),
// duplicate title checks, read_finding, watchlist updates that never overrule the owner,
// decision actions (Build it / Later / No / Mark reviewed), and copyable build briefs.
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
import { ALL_FORUM_SOURCES, searchForums, type ForumSourceKey } from './sources';

export interface ResearchToolContext {
  chatId: number;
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

// Claims at most ONE owner idea for a specific run (chatId) when list_findings hands it out.
// If this run already claimed an idea, returns the same one. If the run fails, releaseClaimedOwnerIdea
// puts it back in the queue so it is never lost or double-consumed.
export async function claimOwnerIdeaForRun(chatId: number): Promise<OwnerIdeaItem | null> {
  const chatTag = String(chatId);

  // 1. Check setup first_idea first.
  const [firstIdea, firstUsed, firstClaimedBy] = await Promise.all([
    settings.get('emp.researcher.q.first_idea'),
    settings.get('emp.researcher.first_idea_used'),
    settings.get('emp.researcher.first_idea_claimed_by'),
  ]);
  if (firstIdea && firstIdea.trim() && firstUsed !== 'true') {
    if (!firstClaimedBy || firstClaimedBy === chatTag) {
      if (firstClaimedBy !== chatTag && chatId > 0) {
        await settings.put('emp.researcher.first_idea_claimed_by', chatTag);
      }
      return { source: 'setup', idea: firstIdea.trim() };
    }
  }

  // 2. Check if this run already claimed a queued research_ideas row.
  if (chatId > 0) {
    const existing = await db.query<{ id: number; idea: string }>(
      "SELECT id, idea FROM research_ideas WHERE status = 'in_progress' AND claimed_by_chat_id = $1 AND is_sample = false ORDER BY id ASC LIMIT 1",
      [chatId],
    );
    if (existing.rows[0]) {
      return { source: 'queue', queueId: existing.rows[0].id, idea: existing.rows[0].idea };
    }

    // Atomically claim the oldest queued idea for this run.
    const claimed = await db.query<{ id: number; idea: string }>(
      `UPDATE research_ideas
       SET status = 'in_progress', claimed_by_chat_id = $1
       WHERE id = (
         SELECT id FROM research_ideas
         WHERE status = 'queued' AND is_sample = false
         ORDER BY id ASC
         LIMIT 1
       )
       RETURNING id, idea`,
      [chatId],
    );
    if (claimed.rows[0]) {
      return { source: 'queue', queueId: claimed.rows[0].id, idea: claimed.rows[0].idea };
    }
    return null;
  }

  // Read-only fallback if chatId <= 0
  const queued = await db.query<{ id: number; idea: string }>(
    "SELECT id, idea FROM research_ideas WHERE status = 'queued' AND is_sample = false ORDER BY id ASC LIMIT 1",
  );
  return queued.rows[0] ? { source: 'queue', queueId: queued.rows[0].id, idea: queued.rows[0].idea } : null;
}

// Consumes ONLY the idea claimed by THIS run when the first finding is saved.
// Returns true if this finding consumed the run's claimed owner idea.
async function consumeClaimedOwnerIdea(chatId: number, findingId: number): Promise<boolean> {
  if (chatId <= 0) return false;
  const chatTag = String(chatId);

  const [firstUsed, firstClaimedBy] = await Promise.all([
    settings.get('emp.researcher.first_idea_used'),
    settings.get('emp.researcher.first_idea_claimed_by'),
  ]);
  if (firstClaimedBy === chatTag && firstUsed !== 'true') {
    await settings.put('emp.researcher.first_idea_used', 'true');
    await settings.del('emp.researcher.first_idea_claimed_by');
    return true;
  }

  const res = await db.query<{ id: number }>(
    `UPDATE research_ideas
     SET status = 'used', finding_id = $2, used_at = now()
     WHERE status = 'in_progress' AND claimed_by_chat_id = $1
     RETURNING id`,
    [chatId, findingId],
  );
  return res.rows.length > 0;
}

// Called when a run fails (or completes without saving any finding, or on startup recovery):
// returns any still-unconsumed claimed idea back to the queue.
export async function releaseClaimedOwnerIdea(chatId: number): Promise<void> {
  if (chatId <= 0) return;
  const chatTag = String(chatId);
  const firstClaimedBy = await settings.get('emp.researcher.first_idea_claimed_by');
  if (firstClaimedBy === chatTag) {
    await settings.del('emp.researcher.first_idea_claimed_by');
  }
  await db.query(
    "UPDATE research_ideas SET status = 'queued', claimed_by_chat_id = NULL WHERE status = 'in_progress' AND claimed_by_chat_id = $1",
    [chatId],
  );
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
    "SELECT count(*)::int AS n FROM research_ideas WHERE status IN ('queued', 'in_progress') AND is_sample = false",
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
    "SELECT * FROM research_ideas WHERE status IN ('queued', 'in_progress') ORDER BY id ASC LIMIT 20",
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
  if (decision === 'reviewed') {
    const { rows } = await db.query<Record<string, unknown>>(
      'UPDATE research SET needs_review = false, updated_at = now() WHERE id = $1 RETURNING *',
      [id],
    );
    const finding = rows[0];
    if (!finding) throw new HttpError(404, 'Finding not found.');
    return { finding, build_brief: null };
  }
  if (decision !== 'build' && decision !== 'later' && decision !== 'no') {
    throw new HttpError(400, 'decision must be one of: build, later, no, reviewed.');
  }
  const { rows } = await db.query<Record<string, unknown>>(
    'UPDATE research SET status = $2, needs_review = false, updated_at = now() WHERE id = $1 RETURNING *',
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

function requireFiveReportParts(fields: {
  who: string | null;
  problem: string | null;
  case_against: string | null;
  pay_today: string | null;
  rivals: string | null;
  pricing: string | null;
  build_scope: string | null;
  build_stack: string | null;
  build_steps: string | null;
  launch_where: string | null;
}): void {
  const missing: string[] = [];
  if (!fields.who) missing.push('who');
  if (!fields.problem) missing.push('problem');
  if (!fields.case_against) missing.push('case_against');
  if (!fields.pay_today) missing.push('pay_today');
  if (!fields.rivals) missing.push('rivals');
  if (!fields.pricing) missing.push('pricing');
  if (!fields.build_scope) missing.push('build_scope');
  if (!fields.build_stack) missing.push('build_stack');
  if (!fields.build_steps) missing.push('build_steps');
  if (!fields.launch_where) missing.push('launch_where');
  if (missing.length) {
    throw new HttpError(
      400,
      `A "build" report requires all five parts. Missing: ${missing.join(', ')}.`,
    );
  }
}

export function buildResearcherTools(): Record<string, ResearchToolHandler> {
  return {
    search_forums: {
      spec: {
        name: 'search_forums',
        description:
          'Search official public APIs (Hacker News via Algolia, Software Recommendations on Stack Exchange) for real user complaints and software requests. Every returned post counts as opened proof. Use web_search and web_fetch for Reddit, app reviews, and other sites.',
        input_schema: {
          type: 'object',
          properties: {
            query: { type: 'string', description: 'Short search phrase, 2 to 6 words.' },
            sources: {
              type: 'array',
              items: { type: 'string', enum: [...ALL_FORUM_SOURCES] },
              description: 'Optional subset of sources to search (hackernews, softwarerecs). Omit to search both.',
            },
          },
          required: ['query'],
          additionalProperties: false,
        },
      },
      doing: (input) => {
        const q = typeof input.query === 'string' ? input.query.trim().slice(0, 60) : '';
        return q ? `Searching Hacker News and Stack Exchange for "${q}"` : 'Searching public APIs';
      },
      run: async (input, ctx) => {
        const query = reqText(input.query, 'query', 160);
        let chosen: ForumSourceKey[] = [...ALL_FORUM_SOURCES];
        if (input.sources !== undefined) {
          if (!Array.isArray(input.sources)) throw new HttpError(400, 'sources must be an array.');
          chosen = input.sources.filter((s): s is ForumSourceKey =>
            typeof s === 'string' && (ALL_FORUM_SOURCES as readonly string[]).includes(s),
          );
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
              `- Source: ${p.attribution}\n  URL: ${p.url}\n  Author: ${p.author}${p.createdAt ? ` | Date: ${p.createdAt.slice(0, 10)}` : ''}\n  Text: ${p.text}`,
            );
          }
          sections.push(lines.join('\n'));
        }

        const note = failedNames.length
          ? `Note: ${failedNames.length} source(s) were unavailable: ${failedNames.join('; ')}. Mention missing sources in your note to the owner and continue with the other sources.\n\n`
          : '';
        return ctx.markOutsideText('public APIs', note + sections.join('\n\n'));
      },
    },

    list_findings: {
      spec: {
        name: 'list_findings',
        description:
          'List earlier product research findings (including dropped ideas) and check if the owner queued an idea to research first. Claiming an owner idea ties it to this run.',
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
      run: async (input, ctx) => {
        const includeDropped = input.include_dropped !== false;
        const [findingsRes, ownerIdea] = await Promise.all([
          db.query<{
            id: number;
            title: string;
            verdict: string | null;
            status: string;
            verdict_why: string | null;
            needs_review: boolean;
            created_at: string;
          }>(
            `SELECT id, title, verdict, status, verdict_why, needs_review, created_at
             FROM research
             WHERE is_sample = false ${includeDropped ? '' : "AND status != 'dropped'"}
             ORDER BY id DESC
             LIMIT 60`,
          ),
          claimOwnerIdeaForRun(ctx.chatId),
        ]);

        const parts: string[] = [];
        if (ownerIdea) {
          parts.push(
            `Queued owner idea assigned to this run (research this FIRST): "${ownerIdea.idea}" (source: ${ownerIdea.source}). Saving your finding automatically marks this idea as researched.`,
          );
        } else {
          parts.push('No owner idea queued. Pick a fresh problem from public sources.');
        }

        if (!findingsRes.rows.length) {
          parts.push('Earlier findings: none yet.');
        } else {
          parts.push(
            'Earlier findings (call read_finding with an id to read the full report):\n' +
              findingsRes.rows
                .map(
                  (f) =>
                    `- [#${f.id}] ${f.title} | verdict=${f.verdict || 'pending'} | status=${f.status}${f.needs_review ? ' | needs_review=true' : ''}${f.verdict_why ? ` | why: ${f.verdict_why}` : ''}`,
                )
                .join('\n'),
          );
        }
        return parts.join('\n\n');
      },
    },

    read_finding: {
      spec: {
        name: 'read_finding',
        description:
          'Read the full saved report for one finding by ID, including all five report parts, proof links and quotes, verdict, owner decision status, and watchlist updates.',
        input_schema: {
          type: 'object',
          properties: {
            id: { type: 'integer', description: 'Finding ID to read.' },
          },
          required: ['id'],
          additionalProperties: false,
        },
      },
      doing: (input) => `Reading finding #${String(input.id || '')}`,
      run: async (input) => {
        const id = Number(input.id);
        if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'id must be a positive finding ID.');
        const { rows } = await db.query<Record<string, unknown>>('SELECT * FROM research WHERE id = $1', [id]);
        const row = rows[0];
        if (!row) throw new HttpError(404, `Finding #${id} not found.`);

        const proof = Array.isArray(row.proof)
          ? (row.proof as Array<{ url?: string; who?: string; quote?: string; opened_at?: string; proves_payment?: boolean; note?: string }>)
          : [];
        const lines: string[] = [
          `Finding #${String(row.id)}: ${String(row.title || '')}${row.is_sample ? ' [SAMPLE]' : ''}`,
          `Verdict: ${String(row.verdict || 'pending')} | Owner status: ${String(row.status || 'new')} | Needs review: ${row.needs_review ? 'yes' : 'no'}`,
          row.verdict_why ? `Verdict why: ${String(row.verdict_why)}` : '',
          row.v1_days ? `V1 build time: ${String(row.v1_days)} days` : '',
          row.monthly_cost !== null && row.monthly_cost !== undefined ? `Monthly running cost: $${Number(row.monthly_cost).toFixed(2)}/month` : '',
          '',
          '1. The problem',
          row.who ? `Who: ${String(row.who)}` : '',
          row.problem ? `Problem: ${String(row.problem)}` : '',
          row.how_often ? `How often: ${String(row.how_often)}` : '',
          row.cost_to_them ? `Cost to them: ${String(row.cost_to_them)}` : '',
          row.example ? `Example: ${String(row.example)}` : '',
          row.case_against ? `Case against: ${String(row.case_against)}` : '',
          '',
          '2. Proof (opened sources)',
          ...(proof.length
            ? proof.map(
                (p) =>
                  `- ${String(p.url || '')} | who: ${String(p.who || '')}${p.proves_payment ? ' [proves payment]' : ''}${p.opened_at ? ` | opened: ${String(p.opened_at)}` : ''}\n  quote: "${String(p.quote || '')}"${p.note ? `\n  note: ${String(p.note)}` : ''}`,
              )
            : ['- None saved.']),
          '',
          '3. Money and rivals',
          row.pay_today ? `Pay today: ${String(row.pay_today)}` : '',
          row.rivals ? `Rivals: ${String(row.rivals)}` : '',
          row.pricing ? `Pricing: ${String(row.pricing)}` : '',
          '',
          '4. How to build it',
          row.build_scope ? `Scope: ${String(row.build_scope)}` : '',
          row.build_stack ? `Stack: ${String(row.build_stack)}` : '',
          row.build_steps ? `Steps: ${String(row.build_steps)}` : '',
          row.build_by_owner ? `Owner tasks: ${String(row.build_by_owner)}` : '',
          '',
          '5. How to launch it',
          row.launch_where ? `Where: ${String(row.launch_where)}` : '',
          row.launch_posts ? `Post ideas: ${String(row.launch_posts)}` : '',
          row.watchlist_notes ? `\nWatchlist changes:\n${String(row.watchlist_notes)}` : '',
          row.notes ? `\nNotes:\n${String(row.notes)}` : '',
        ];
        return lines.filter((l, idx, arr) => !(l === '' && arr[idx - 1] === '')).join('\n').trim();
      },
    },

    save_finding: {
      spec: {
        name: 'save_finding',
        description:
          'Save a researched product finding with verdict "build" or "drop". Every proof link must have been opened in this run, every quote AND author ("who") must appear in the opened page text, and a "build" verdict requires two different people on two different opened pages, at least one checked quote marked proves_payment: true showing current spend/time, all five report parts, and v1_days/monthly_cost within owner limits.',
        input_schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            verdict: { type: 'string', enum: ['build', 'drop'] },
            verdict_why: { type: 'string', description: 'One concise line explaining why build or drop.' },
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
                  who: { type: 'string', description: 'Exact public username or author shown on the opened page.' },
                  proves_payment: { type: 'boolean', description: 'Set true on the proof item(s) whose quote shows people already pay in money or recurring hours.' },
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
          requireFiveReportParts({
            who,
            problem,
            case_against: caseAgainst,
            pay_today: payToday,
            rivals,
            pricing,
            build_scope: buildScope,
            build_stack: buildStack,
            build_steps: buildSteps,
            launch_where: launchWhere,
          });
        }

        const status = verdict === 'build' ? 'new' : 'dropped';
        const { rows } = await db.query<{ id: number }>(
          `INSERT INTO research (
             title, who, problem, how_often, cost_to_them, example, case_against,
             proof, pay_today, rivals, pricing, v1_days, monthly_cost,
             build_scope, build_stack, build_steps, build_by_owner,
             launch_where, launch_posts, verdict, verdict_why, status, notes, owner_idea, is_sample
           ) VALUES (
             $1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,false,false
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
          ],
        );

        const newId = rows[0].id;
        // Automatically mark ONLY the owner idea claimed by this run (never consumes a second idea).
        const consumed = await consumeClaimedOwnerIdea(ctx.chatId, newId);
        if (consumed) {
          await db.query('UPDATE research SET owner_idea = true WHERE id = $1', [newId]);
        }

        return `Saved finding #${newId} ("${title}") with verdict "${verdict}" and ${verifiedProof.length} verified proof link(s).${similarWarning}`;
      },
    },

    update_finding: {
      spec: {
        name: 'update_finding',
        description:
          'Save watchlist updates beside an existing finding. Never overrules an owner decision (build, later, no); marks the finding "Something changed, look again". Any change to verdict "build" must pass the same proof and five-part report checks as save_finding.',
        input_schema: {
          type: 'object',
          properties: {
            id: { type: 'integer', description: 'Existing finding ID to update.' },
            watchlist_note: { type: 'string', description: 'What changed since last time.' },
            who: { type: 'string' },
            problem: { type: 'string' },
            pay_today: { type: 'string' },
            pricing: { type: 'string' },
            rivals: { type: 'string' },
            case_against: { type: 'string' },
            v1_days: { type: 'integer' },
            monthly_cost: { type: 'number' },
            build_scope: { type: 'string' },
            build_stack: { type: 'string' },
            build_steps: { type: 'string' },
            build_by_owner: { type: 'string' },
            launch_where: { type: 'string' },
            launch_posts: { type: 'string' },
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
                  proves_payment: { type: 'boolean' },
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
          status: string;
          who: string | null;
          problem: string | null;
          case_against: string | null;
          pay_today: string | null;
          rivals: string | null;
          pricing: string | null;
          v1_days: number | null;
          monthly_cost: number | null;
          build_scope: string | null;
          build_stack: string | null;
          build_steps: string | null;
          build_by_owner: string | null;
          launch_where: string | null;
          launch_posts: string | null;
          proof: VerifiedProofItem[];
          watchlist_notes: string | null;
        }>('SELECT * FROM research WHERE id = $1 AND is_sample = false', [id]);
        const row = existingRes.rows[0];
        if (!row) throw new HttpError(404, `Finding #${id} not found.`);

        let addedProof: VerifiedProofItem[] = [];
        if (input.new_proof !== undefined) {
          if (!Array.isArray(input.new_proof)) throw new HttpError(400, 'new_proof must be an array.');
          addedProof = ctx.proof.verifyProofItems(input.new_proof as ProofInput[]);
        }

        const mergedWho = optText(input.who, 'who', 500) ?? row.who;
        const mergedProblem = optText(input.problem, 'problem', 2500) ?? row.problem;
        const mergedCaseAgainst = optText(input.case_against, 'case_against', 2000) ?? row.case_against;
        const mergedPayToday = optText(input.pay_today, 'pay_today', 1200) ?? row.pay_today;
        const mergedRivals = optText(input.rivals, 'rivals', 2000) ?? row.rivals;
        const mergedPricing = optText(input.pricing, 'pricing', 600) ?? row.pricing;
        const mergedBuildScope = optText(input.build_scope, 'build_scope', 2500) ?? row.build_scope;
        const mergedBuildStack = optText(input.build_stack, 'build_stack', 2000) ?? row.build_stack;
        const mergedBuildSteps = optText(input.build_steps, 'build_steps', 3500) ?? row.build_steps;
        const mergedBuildByOwner = optText(input.build_by_owner, 'build_by_owner', 1500) ?? row.build_by_owner;
        const mergedLaunchWhere = optText(input.launch_where, 'launch_where', 1200) ?? row.launch_where;
        const mergedLaunchPosts = optText(input.launch_posts, 'launch_posts', 2000) ?? row.launch_posts;

        const mergedV1Days =
          input.v1_days !== undefined && input.v1_days !== null ? Number(input.v1_days) : row.v1_days;
        const mergedMonthlyCost =
          input.monthly_cost !== undefined && input.monthly_cost !== null
            ? Number(input.monthly_cost)
            : row.monthly_cost;

        if (mergedV1Days !== null && (!Number.isInteger(mergedV1Days) || mergedV1Days < 1 || mergedV1Days > 365)) {
          throw new HttpError(400, 'v1_days must be a whole number of days from 1 to 365.');
        }
        if (mergedMonthlyCost !== null && (!Number.isFinite(mergedMonthlyCost) || mergedMonthlyCost < 0 || mergedMonthlyCost > 100000)) {
          throw new HttpError(400, 'monthly_cost must be a number of USD/month (0 or higher).');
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
              pay_today: mergedPayToday || '',
              v1_days: mergedV1Days ?? NaN,
              monthly_cost: mergedMonthlyCost ?? NaN,
            },
            limits,
          );
          requireFiveReportParts({
            who: mergedWho,
            problem: mergedProblem,
            case_against: mergedCaseAgainst,
            pay_today: mergedPayToday,
            rivals: mergedRivals,
            pricing: mergedPricing,
            build_scope: mergedBuildScope,
            build_stack: mergedBuildStack,
            build_steps: mergedBuildSteps,
            launch_where: mergedLaunchWhere,
          });
        }

        const stamp = new Date().toISOString().slice(0, 10);
        const mergedWatchNotes = [row.watchlist_notes, `[${stamp}] ${watchNote}`].filter(Boolean).join('\n');

        // An employee NEVER overrules an owner's decision (build, later, no).
        // Save new facts beside the finding and flag needs_review = true ("Something changed, look again").
        // If an undecided 'dropped' finding is upgraded to 'build' (passing all checks), surface it in 'new'.
        const ownerDecided = row.status === 'build' || row.status === 'later' || row.status === 'no';
        const nextStatus = ownerDecided
          ? row.status
          : newVerdict === 'build' && row.status === 'dropped'
            ? 'new'
            : row.status;

        const verdictWhy = optText(input.verdict_why, 'verdict_why', 600);

        await db.query(
          `UPDATE research
           SET watchlist_notes = $2,
               proof = $3::jsonb,
               who = $4,
               problem = $5,
               case_against = $6,
               pay_today = $7,
               rivals = $8,
               pricing = $9,
               v1_days = $10,
               monthly_cost = $11,
               build_scope = $12,
               build_stack = $13,
               build_steps = $14,
               build_by_owner = $15,
               launch_where = $16,
               launch_posts = $17,
               verdict = COALESCE($18, verdict),
               verdict_why = COALESCE($19, verdict_why),
               status = $20,
               needs_review = true,
               updated_at = now()
           WHERE id = $1`,
          [
            id,
            mergedWatchNotes,
            JSON.stringify(combinedProof),
            mergedWho,
            mergedProblem,
            mergedCaseAgainst,
            mergedPayToday,
            mergedRivals,
            mergedPricing,
            mergedV1Days,
            mergedMonthlyCost,
            mergedBuildScope,
            mergedBuildStack,
            mergedBuildSteps,
            mergedBuildByOwner,
            mergedLaunchWhere,
            mergedLaunchPosts,
            newVerdict,
            verdictWhy,
            nextStatus,
          ],
        );

        return `Saved watchlist update on finding #${id} ("${row.title}") and flagged it for owner review ("Something changed, look again"). Owner status remains "${nextStatus}".`;
      },
    },
  };
}
