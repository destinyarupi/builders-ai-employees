// Can somebody in the owner's country take this job? Reads the place words of a job post
// ("USA Only", "Europe", "Remote (Worldwide)") with plain rules, no call to Claude.

const NAMES = new Intl.DisplayNames(['en'], { type: 'region' });

const CONTINENTS: Record<string, string> = {
  europe:
    'AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FR GB GR HR HU IE IS IT LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SK SM UA VA XK',
  africa:
    'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RW SC SD SL SN SO SS ST SZ TD TG TN TZ UG ZA ZM ZW',
  asia:
    'AE AF AM AZ BD BH BN BT CN GE HK ID IL IN IQ IR JO JP KG KH KR KW KZ LA LB LK MM MN MO MV MY NP OM PH PK PS QA SA SG SY TH TJ TL TM TR TW UZ VN YE',
  north: 'CA MX US',
  latin: 'AR BB BO BR BS BZ CL CO CR CU DM DO EC GD GT GY HN HT JM KN LC MX NI PA PE PY SR SV TT UY VC VE',
  oceania: 'AU FJ NZ PG SB TO VU WS',
};
const list = (key: string): string[] => CONTINENTS[key].split(' ');
const MIDDLE_EAST = 'AE BH CY EG IL IQ IR JO KW LB OM PS QA SA SY TR YE'.split(' ');
const EU = 'AT BE BG CY CZ DE DK EE ES FI FR GR HR HU IE IT LT LU LV MT NL PL PT RO SE SI SK'.split(' ');
const ALL = Array.from(new Set(Object.values(CONTINENTS).flatMap((c) => c.split(' '))));

const REGIONS: Array<[RegExp, string[]]> = [
  [/\b(?:emea)\b/, [...list('europe'), ...list('africa'), ...MIDDLE_EAST]],
  [/\b(?:european union|eu|eea)\b/, EU],
  [/\b(?:europe|european)\b/, list('europe')],
  [/\b(?:africa|african)\b(?!.*\bsouth africa\b)|\bafrica\b/, list('africa')],
  [/\b(?:apac|asia[ -]pacific)\b/, [...list('asia'), ...list('oceania')]],
  [/\b(?:asia)\b/, list('asia')],
  [/\b(?:middle east|mena|gcc)\b/, MIDDLE_EAST],
  [/\b(?:latam|latin america|south america|central america)\b/, list('latin')],
  [/\b(?:north america|namer)\b/, list('north')],
  [/\b(?:americas)\b/, [...list('north'), ...list('latin')]],
  [/\b(?:oceania|anz)\b/, list('oceania')],
  [/\b(?:nordics?|scandinavia)\b/, ['DK', 'FI', 'IS', 'NO', 'SE']],
  [/\b(?:dach)\b/, ['AT', 'CH', 'DE']],
  [/\b(?:benelux)\b/, ['BE', 'LU', 'NL']],
];

const OTHER_NAMES: Record<string, string[]> = {
  GB: ['uk', 'great britain', 'britain', 'england', 'scotland', 'wales', 'northern ireland', 'london'],
  US: ['usa', 'us', 'united states of america', 'america', 'new york', 'san francisco', 'nyc', 'bay area'],
  NL: ['holland', 'the netherlands'],
  AE: ['uae', 'dubai'],
  CZ: ['czech republic', 'czechia'],
  TR: ['turkey'],
  CI: ['ivory coast'],
  KR: ['korea'],
  CD: ['drc', 'dr congo'],
};

function flat(text: string): string {
  return ` ${text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\bu\.\s?s\.(?:\s?a\.)?/g, 'us')
    .replace(/\bu\.\s?k\./g, 'uk')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

// "Georgia" is more often the American state, so only the city names the country.
const COUNTRY_NAMES: Array<[string, string[]]> = ALL.map((code) => [
  code,
  Array.from(new Set([code === 'GE' ? 'tbilisi' : NAMES.of(code) || code, ...(OTHER_NAMES[code] || [])])).map((n) => flat(n).trim()),
]);

// Countries named in a text. The small word "us" only counts in capitals, "join us" is no country.
export function countriesIn(text: string): string[] {
  let words = flat(text);
  if (!/\bUS\b|U\.\s?S\./.test(text)) words = words.replace(/ us (?=.|$)/g, ' ');
  words = words.replace(/ new mexico /g, ' ');
  return COUNTRY_NAMES.filter(([, names]) => names.some((n) => words.includes(` ${n} `))).map(([code]) => code);
}

export function regionsIn(text: string): string[] {
  const words = flat(text);
  const found = new Set<string>();
  for (const [pattern, codes] of REGIONS) {
    // "South Africa" is one country, not the continent.
    const said = codes === REGIONS[3][1] ? words.replace(/ south africa /g, ' ') : words;
    if (pattern.test(said)) for (const c of codes) found.add(c);
  }
  return Array.from(found);
}

const ANYWHERE = /\b(?:worldwide|world wide|anywhere|global|globally|any country|any location|international|fully distributed)\b/;

export type PlaceFit = 'yes' | 'no' | 'unknown';

// "no" only when the post names places and the owner's country is not one of them.
export function placeFit(place: string | null, mine: string[]): PlaceFit {
  if (!place || !mine.length) return 'unknown';
  const named = new Set([...countriesIn(place), ...regionsIn(place)]);
  if (named.size) {
    if (mine.some((c) => named.has(c))) return 'yes';
    // "Remote worldwide, US hours" still means worldwide.
    return ANYWHERE.test(flat(place)) ? 'yes' : 'no';
  }
  return ANYWHERE.test(flat(place)) ? 'yes' : 'unknown';
}
