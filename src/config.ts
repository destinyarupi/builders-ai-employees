import * as brandLoader from './brand';
import type { BrandConfig } from './brand';

function parseBool(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  return /^(1|true|yes|on)$/i.test(String(value).trim());
}

export interface AppConfig {
  port: number;
  databaseUrl: string;
  databaseCa: string;
  dataDir: string;
  password: string;
  sessionSecret: string;
  anthropicApiKey: string;
  gatewayUrl: string;
  gatewayKey: string;
  publicUrl: string;
  timezone: string;
  secureCookies: boolean;
  minPasswordLength: number;
  minSecretLength: number;
  brand: BrandConfig;
}

export function readConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const brand: BrandConfig = brandLoader.load(env.SETTINGS_FILE);
  return {
    port: env.PORT !== undefined && env.PORT !== '' ? Number(env.PORT) : 3000,
    databaseUrl: env.DATABASE_URL || '',
    databaseCa: env.DATABASE_CA || '',
    dataDir: env.DATA_DIR || '',
    // No secret has a default. Set these in .env before starting.
    password: env.DASHBOARD_PASSWORD || '',
    sessionSecret: env.SESSION_SECRET || '',
    anthropicApiKey: (env.ANTHROPIC_API_KEY || '').trim(),
    gatewayUrl: (env.GATEWAY_URL || '').trim(),
    gatewayKey: (env.GATEWAY_KEY || '').trim(),
    publicUrl: (env.PUBLIC_URL || 'http://localhost:3000').replace(/\/$/, ''),
    timezone: env.APP_TIMEZONE || brand.timezone,
    secureCookies: parseBool(env.SECURE_COOKIES, false),
    minPasswordLength: 12,
    minSecretLength: 32,
    brand,
  };
}

const config: AppConfig = readConfig();

export function validateConfig(cfg: AppConfig = config): void {
  const problems: string[] = [];
  if (!cfg.password || cfg.password.length < cfg.minPasswordLength) {
    problems.push(`DASHBOARD_PASSWORD must be at least ${cfg.minPasswordLength} characters.`);
  }
  if (!cfg.sessionSecret || cfg.sessionSecret.length < cfg.minSecretLength) {
    problems.push(`SESSION_SECRET must be at least ${cfg.minSecretLength} characters.`);
  }
  if (cfg.gatewayKey && cfg.gatewayKey.length < cfg.minSecretLength) {
    problems.push(`GATEWAY_KEY must be at least ${cfg.minSecretLength} characters when set.`);
  }
  if (problems.length) {
    throw new Error('Refusing to start with missing or weak secrets:\n- ' + problems.join('\n- '));
  }
}

// Removes any configured secret from logs or error messages before output.
export function redactSecrets(input: string, cfg: AppConfig = config): string {
  let out = String(input);
  const secrets = [cfg.anthropicApiKey, cfg.gatewayKey, cfg.sessionSecret, cfg.password].filter(
    (s) => s.length >= 6,
  );
  for (const secret of secrets) {
    out = out.split(secret).join('[redacted]');
  }
  return out;
}

export default config;
