// Reads settings.json (name, owner, logo, accent colour, currency, time zone, model IDs)
// and computes safe CSS variables and public branding JSON.
import fs from 'fs';
import path from 'path';

export interface RgbColor {
  hex: string;
  r: number;
  g: number;
  b: number;
}

export interface CurrencyConfig {
  code: string;
  symbol: string;
  locale: string;
}

export interface ModelsConfig {
  everyday: string;
  deep: string;
}

export interface BrandConfig {
  name: string;
  ownerName: string;
  logo: string;
  accentColor: string;
  rgb: RgbColor;
  currency: CurrencyConfig;
  timezone: string;
  models: ModelsConfig;
}

export interface PublicBrand {
  name: string;
  ownerName: string;
  logo: string;
  accentColor: string;
  currency: CurrencyConfig;
  timezone: string;
  models: ModelsConfig;
}

const DEFAULTS = {
  name: "Builder's AI Employees",
  ownerName: 'Owner',
  logo: '/logo.svg',
  accentColor: '#3e6ae1',
  currency: { code: 'USD', symbol: '$', locale: 'en-US' },
  timezone: 'UTC',
  models: {
    everyday: 'claude-sonnet-5-6',
    deep: 'claude-opus-5-6',
  },
};

function parseHex(value: unknown): RgbColor | null {
  const clean = typeof value === 'string' ? value.trim() : '';
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(clean);
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  return {
    hex: '#' + hex.toLowerCase(),
    r: parseInt(hex.slice(0, 2), 16),
    g: parseInt(hex.slice(2, 4), 16),
    b: parseInt(hex.slice(4, 6), 16),
  };
}

function mix({ r, g, b }: RgbColor, target: number, ratio: number): string {
  const ch = (a: number, t: number): number => Math.round(a + (t - a) * ratio);
  const toHex = (n: number): string => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(ch(r, target))}${toHex(ch(g, target))}${toHex(ch(b, target))}`;
}

export function validTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

function validLogo(logo: unknown): logo is string {
  if (typeof logo !== 'string') return false;
  const v = logo.trim();
  return /^\/[a-zA-Z0-9._/-]+$/.test(v) || /^https?:\/\/\S+$/i.test(v);
}

function validModelId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9._-]{2,80}$/i.test(value.trim());
}

export function load(filePath?: string): BrandConfig {
  const file = filePath || path.join(__dirname, '..', '..', 'settings.json');
  let raw: Record<string, unknown> = {};
  if (fs.existsSync(file)) {
    raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  }
  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 80) : DEFAULTS.name;
  const ownerName = typeof raw.ownerName === 'string' && raw.ownerName.trim() ? raw.ownerName.trim().slice(0, 60) : DEFAULTS.ownerName;
  const logo = validLogo(raw.logo) ? raw.logo.trim() : DEFAULTS.logo;
  const defaultRgb = parseHex(DEFAULTS.accentColor) as RgbColor;
  const rgb = parseHex(raw.accentColor) || defaultRgb;
  const currencyRaw = (raw.currency && typeof raw.currency === 'object' ? raw.currency : {}) as Record<string, unknown>;
  const currency: CurrencyConfig = {
    code: typeof currencyRaw.code === 'string' && /^[A-Z]{3}$/.test(currencyRaw.code.trim()) ? currencyRaw.code.trim() : DEFAULTS.currency.code,
    symbol: typeof currencyRaw.symbol === 'string' && currencyRaw.symbol.trim() ? currencyRaw.symbol.trim().slice(0, 6) : DEFAULTS.currency.symbol,
    locale: typeof currencyRaw.locale === 'string' && /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(currencyRaw.locale.trim()) ? currencyRaw.locale.trim() : DEFAULTS.currency.locale,
  };
  const timezone = validTimezone(raw.timezone) ? raw.timezone.trim() : DEFAULTS.timezone;
  const modelsRaw = (raw.models && typeof raw.models === 'object' ? raw.models : {}) as Record<string, unknown>;
  const models: ModelsConfig = {
    everyday: validModelId(modelsRaw.everyday) ? modelsRaw.everyday.trim() : DEFAULTS.models.everyday,
    deep: validModelId(modelsRaw.deep) ? modelsRaw.deep.trim() : DEFAULTS.models.deep,
  };
  return { name, ownerName, logo, accentColor: rgb.hex, rgb, currency, timezone, models };
}

export function cssFor(brand: BrandConfig): string {
  const { rgb } = brand;
  const hover = mix(rgb, 0, 0.16);
  const onWash = mix(rgb, 0, 0.34);
  const darkLink = mix(rgb, 255, 0.56);
  const darkOnWash = mix(rgb, 255, 0.7);
  return [
    ':root{',
    `--signal:${rgb.hex};`,
    `--signal-hover:${hover};`,
    `--signal-wash:rgba(${rgb.r},${rgb.g},${rgb.b},.12);`,
    `--link:${hover};`,
    `--on-wash:${onWash};`,
    `--tint:${rgb.r} ${rgb.g} ${rgb.b};`,
    '}',
    ':root[data-theme=dark]{',
    `--signal-wash:rgba(${rgb.r},${rgb.g},${rgb.b},.24);`,
    `--link:${darkLink};`,
    `--on-wash:${darkOnWash};`,
    `--tint:${Math.min(255, rgb.r + 90)} ${Math.min(255, rgb.g + 90)} ${Math.min(255, rgb.b + 90)};`,
    '}',
  ].join('');
}

export function publicBrand(brand: BrandConfig): PublicBrand {
  return {
    name: brand.name,
    ownerName: brand.ownerName,
    logo: brand.logo,
    accentColor: brand.accentColor,
    currency: brand.currency,
    timezone: brand.timezone,
    models: brand.models,
  };
}
