// Optional nightly Postgres dump saved to DATA_DIR/backups, keeping the last 30 days.
// Passes connection parameters through environment variables so passwords never appear
// on the pg_dump command line, process list, or failure logs.
import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import config, { redactSecrets } from './config';
import { errorMessage } from './http';

const run = promisify(execFile);
const HOUR = 3600 * 1000;
const KEEP_DAYS = 30;
const LATE_AFTER = 36 * HOUR;

const backupDir = (dataDir = config.dataDir): string => path.join(dataDir, 'backups');
const enabled = (): boolean => Boolean(config.secureCookies && config.dataDir && config.databaseUrl);
let running = false;

export interface BackupOptions {
  databaseUrl?: string;
  databaseCa?: string;
  dataDir?: string;
  pgDumpBin?: string;
  pgRestoreBin?: string;
}

const SSL_PARAM_MAP: Record<string, string> = {
  sslmode: 'PGSSLMODE',
  sslrootcert: 'PGSSLROOTCERT',
  sslcert: 'PGSSLCERT',
  sslkey: 'PGSSLKEY',
  sslcrl: 'PGSSLCRL',
};

export function pgEnvFromUrl(databaseUrl: string, databaseCa = ''): Record<string, string> {
  const parsed = new URL(databaseUrl);
  const env: Record<string, string> = {};
  if (parsed.hostname) env.PGHOST = parsed.hostname;
  if (parsed.port) env.PGPORT = parsed.port;
  if (parsed.username) env.PGUSER = decodeURIComponent(parsed.username);
  if (parsed.password) env.PGPASSWORD = decodeURIComponent(parsed.password);
  const dbName = parsed.pathname.replace(/^\/+/, '');
  if (dbName) env.PGDATABASE = decodeURIComponent(dbName);
  for (const [param, envKey] of Object.entries(SSL_PARAM_MAP)) {
    const val = parsed.searchParams.get(param);
    if (val) env[envKey] = val;
  }
  if (databaseCa) {
    env.PGSSLMODE = 'verify-full';
    env.PGSSLROOTCERT = databaseCa;
  }
  return env;
}

function list(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.dump$/.test(f)).sort();
}

function newestAge(): number {
  const dir = backupDir();
  const last = list(dir).pop();
  return last ? Date.now() - fs.statSync(path.join(dir, last)).mtimeMs : Infinity;
}

export async function backup(options: BackupOptions = {}): Promise<string> {
  const databaseUrl = options.databaseUrl ?? config.databaseUrl;
  const databaseCa = options.databaseCa ?? config.databaseCa;
  const dataDir = options.dataDir ?? config.dataDir;
  const pgDumpBin = options.pgDumpBin ?? 'pg_dump';
  const pgRestoreBin = options.pgRestoreBin ?? 'pg_restore';

  const dir = backupDir(dataDir);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, new Date().toISOString().slice(0, 10) + '.dump');
  const partial = file + '.partial';
  const pgEnv = pgEnvFromUrl(databaseUrl, databaseCa);
  let rawUrlPass = '';
  try {
    rawUrlPass = new URL(databaseUrl).password || '';
  } catch {
    // Ignore malformed URL here; pgEnvFromUrl already validated it.
  }
  const extraSecrets = [databaseUrl, rawUrlPass, pgEnv.PGPASSWORD || ''].filter(Boolean);

  try {
    await run(
      pgDumpBin,
      ['--format=custom', '--schema=public', '--no-owner', '--no-privileges', '--file=' + partial],
      { env: { ...process.env, ...pgEnv }, timeout: 10 * 60 * 1000 },
    );
    const { stdout } = await run(pgRestoreBin, ['--list', partial]);
    for (const table of ['settings', 'employee_drafts', 'employee_routines', 'research', 'outreach', 'jobs', 'resumes', 'resume_lines', 'job_resumes', 'posts', 'shots', 'trends']) {
      if (!stdout.includes(`TABLE DATA public ${table}`)) {
        throw new Error(`the backup is missing the ${table} table`);
      }
    }
    fs.renameSync(partial, file);
    for (const old of list(dir).slice(0, -KEEP_DAYS)) fs.unlinkSync(path.join(dir, old));
    console.log('backup saved:', path.basename(file), fs.statSync(file).size, 'bytes');
    return file;
  } catch (err) {
    fs.rmSync(partial, { force: true });
    const msg = redactSecrets(errorMessage(err), config, extraSecrets);
    throw new Error(msg);
  }
}

export async function tick(options: BackupOptions = {}): Promise<void> {
  try {
    if (options.pgDumpBin || newestAge() > 23 * HOUR) await backup(options);
  } catch (err) {
    const extra = options.databaseUrl ? [options.databaseUrl] : [];
    console.error('backup failed, trying again in an hour:', redactSecrets(errorMessage(err), config, extra));
  }
}

export function start(): void {
  if (!enabled()) return;
  running = true;
  fs.mkdirSync(backupDir(), { recursive: true, mode: 0o700 });
  void tick();
  setInterval(() => { void tick(); }, HOUR).unref();
}

export function status(): 'off' | 'ok' | 'late' {
  if (!running || !enabled()) return 'off';
  return newestAge() < LATE_AFTER ? 'ok' : 'late';
}
