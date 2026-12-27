// Is everything this text claims about the owner really in the owner's own facts?
// Plain rules, no call to Claude. Numbers and tools are the two things that get invented.
import { straighten } from './textchecks';

const NUMBER_WORDS: Record<string, string> = {
  two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', ten: '10', eleven: '11', twelve: '12',
  fifteen: '15', twenty: '20', thirty: '30', forty: '40', fifty: '50', hundred: '100', dozen: '12', dozens: 'dozens', hundreds: 'hundreds',
  thousands: 'thousands', millions: 'millions',
};
const COUNTED =
  /\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|(?:a |one )?hundred|(?:a )?dozen|dozens|hundreds|thousands|millions)\b(?:\s+(?:of|more|full|different|separate|major|enterprise|small|large|years?'?))*\s+(?:years?|months?|weeks?|days?|hours?|clients?|customers?|companies|projects?|people|users?|teams?|engineers?|developers?|products?|apps?|sites?|websites?|systems?|workflows?|automations?|countries|languages|dollars|percent|members?|leads?|employees?|reports?|tools?|certifications?)\b/gi;

// "10k", "$1.2M", "40 percent" and "ten clients" become 10000, 1200000, 40% and 10.
export function claimedNumbers(raw: string): string[] {
  const text = straighten(raw).replace(/(\d)[,\u00a0 ](?=\d{3}\b)/g, '$1');
  const found = new Set<string>();
  for (const m of text.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)\s?(%|percent\b|k\b|m\b|bn?\b|thousand\b|million\b|billion\b)?/gi)) {
    const unit = (m[2] || '').toLowerCase();
    const size = /^(?:k|thousand)$/.test(unit) ? 1e3 : /^(?:m|million)$/.test(unit) ? 1e6 : /^(?:bn?|billion)$/.test(unit) ? 1e9 : 1;
    const value = String(Math.round(Number(m[1]) * size * 100) / 100);
    found.add(unit === '%' || unit === 'percent' ? `${value}%` : value);
  }
  for (const m of text.matchAll(COUNTED)) {
    const word = m[1].toLowerCase().replace(/^(?:a|one) /, '');
    found.add(NUMBER_WORDS[word] || word);
  }
  return Array.from(found);
}

export function unknownNumbers(text: string, facts: string): string[] {
  const known = new Set(claimedNumbers(facts));
  return claimedNumbers(text).filter((n) => !known.has(n));
}

// Tools, languages and platforms that are written like normal words, so their shape does not give them away.
const TOOLS = `
airtable alteryx amplitude angular ansible apache asana atlassian azure bash bigquery bitbucket bootstrap braze bubble celery chef cisco
clickhouse cloudflare confluence contentful cypress databricks datadog dbt django docker drupal dynatrace elasticsearch elixir ember
erlang expressjs fastapi figma firebase fivetran flask flutter gatsby gitlab grafana gradle graphql greenhouse hadoop haskell helm heroku
hotjar huggingface informatica intercom jenkins jira jquery julia jupyter kafka keras kibana kotlin kubernetes langchain laravel linux
llamaindex looker magento mailchimp marketo matlab maven memcached metabase mixpanel mongodb mysql netsuite nginx nextjs nodejs numpy okta
openai opensearch openstack oracle outreach.io pagerduty pandas perl photoshop pinecone playwright postgres postgresql postman prefect prometheus
pulumi puppet pytorch quickbooks rabbitmq redis redshift retool ruby salesforce sap scala segment selenium sentry shopify sketch
slack snowflake solidity splunk springboot stripe supabase svelte tableau tailwind tensorflow terraform trello twilio typescript unity unreal
vercel vue webflow webpack wordpress workday xero zapier zendesk zoho javascript python java php golang
claude chatgpt gemini copilot cursor kubernetes photoshop illustrator indesign premiere autocad solidworks powerpoint
`.trim().split(/\s+/);
// These are everyday words too. They only count with a capital letter, and not as the first word of a sentence.
const TWO_MEANINGS = ['Excel', 'Go', 'Rust', 'Swift', 'React', 'Make', 'Spark', 'Notion', 'Linear', 'Access', 'Express', 'Spring', 'Rails', 'Hive', 'Airflow', 'Node', 'Chef', 'Puppet', 'Segment', 'Sketch', 'Outlook', 'Teams', 'Word', 'Gusto', 'Ramp'];
const WEAK = new Set(['chef', 'puppet', 'segment', 'sketch', 'cursor', 'oracle', 'unity', 'ember', 'helm', 'bubble', 'julia', 'outreach.io', 'greenhouse', 'copilot', 'slack']);
const SAME: Record<string, string> = {
  postgresql: 'postgres', js: 'javascript', javascript: 'javascript', ts: 'typescript', node: 'nodejs', 'node.js': 'nodejs', 'next.js': 'nextjs', 'vue.js': 'vue',
  'react.js': 'react', reactjs: 'react', k8s: 'kubernetes', golang: 'go', gcp: 'googlecloud', py: 'python',
};
// Capital letters that are no claim about a skill.
const NOT_A_TOOL = new Set(
  'i a us usa uk eu uae ok pm am id hq ceo cto coo cfo vp hr pr faq asap cv pdf est cst mst pst et ct mt pt gmt utc wat cet bst b2b b2c usd eur gbp ngn cad aud phd mba msc bsc ba bs ma ms ps re fyi tbd llc inc ltd'.split(' '),
);

function toolKey(word: string): string {
  const low = word.toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9+#]+$/g, '');
  const one = SAME[low] || low.replace(/\.js$/, 'js').replace(/[.\-_/]/g, '');
  return SAME[one] || one;
}

function toolWords(raw: string, title: boolean): Map<string, string> {
  const text = straighten(raw.replace(/\n/g, ' . ')).replace(/https?:\/\/\S+|\S+@\S+/g, ' ');
  const found = new Map<string, string>();
  const listed = new Set(TOOLS);
  let startsSentence = true;
  for (const m of text.matchAll(/[\p{L}\p{N}][\p{L}\p{N}+#.&_-]*|[.!?:]/gu)) {
    const word = m[0].replace(/[.&_-]+$/, '');
    if (!word) {
      startsSentence = true;
      continue;
    }
    const first = startsSentence && !title;
    startsSentence = /[.!?]$/.test(m[0]);
    for (const part of [word, ...(word.includes('-') ? word.split('-') : [])]) {
      const low = part.toLowerCase();
      const plain = low.replace(/[.\-]/g, '');
      const capital = /^\p{Lu}/u.test(part);
      const shaped =
        // HubSpot, n8n, AWS, C++, Node.js. Not "3rd", "Q4", "2nd" or "24-hour".
        (/\p{Ll}\p{Lu}/u.test(part) || /^\p{Lu}{2,}s?$/u.test(part) || /^\p{L}+\d+\p{L}+$/u.test(part) || /[+#]$/.test(part) || /\.(?:js|io|ai|net)$/i.test(part)) &&
        !NOT_A_TOOL.has(low);
      const known = listed.has(low) || listed.has(plain);
      const weak = WEAK.has(low) && (!capital || first);
      const twoMeanings = TWO_MEANINGS.includes(part) && !first;
      if (shaped || (known && !weak) || twoMeanings) found.set(toolKey(part), part);
    }
  }
  return found;
}

function holdsTool(facts: string, key: string): boolean {
  const words = new Set((straighten(facts).match(/[\p{L}\p{N}][\p{L}\p{N}+#.&_-]*/gu) || []).flatMap((w) => [w, ...w.split(/[-/]/)]).map(toolKey));
  const one = key.replace(/s$/, '');
  if (words.has(key) || words.has(one) || words.has(`${one}s`)) return true;
  // "Hub Spot" and "Google Cloud" are two words in some texts.
  return key.length >= 6 && facts.toLowerCase().replace(/[^a-z0-9]/g, '').includes(key);
}

export function unknownTools(text: string, facts: string, title = false): string[] {
  return Array.from(toolWords(text, title)).filter(([key]) => key && !holdsTool(facts, key)).map(([, word]) => word);
}

const MINE = /\b(?:i|i'm|i've|i'd|i'll|my|me|mine|myself)\b/i;
const NOT_CLAIMED =
  /\b(?:not|never|haven't|hasn't|don't|didn't|isn't|without|no (?:hands-on |direct |paid |real )?experience|new to|yet to|learn|learning|instead of|rather than|willing to|want to|would like to|keen to|pick up)\b/i;
const ABOUT_THEM = /\b(?:you|your (?:post|team|ad|advert|company|stack|product|site|website|customers|job))\b/i;
const NOTICED = /\b(?:saw|see|read|noticed|notice|know|understand|found|asks?|mentions?|says?|post|need|use|run|looking for)\b/i;

// The sentences where the owner says something about himself or herself. The rest talks about the employer.
export function ownSentences(text: string): string[] {
  return straighten(text.replace(/\n+/g, '. '))
    .split(/(?<=[.!?;])\s+/)
    .flatMap((s) => s.split(/,\s+(?=(?:and |but )?(?:I|my)\b)|\s+but\s+/))
    .filter((s) => MINE.test(s) || /^(?:built|led|managed|ran|created|designed|shipped|worked|cut|grew|saved)\b/i.test(s.trim()));
}

export interface ClaimProblems {
  numbers: string[];
  tools: string[];
}

// For letters and messages. What the owner claims must be in the facts. What the text says about the
// employer may also come from the job post.
export function checkClaims(text: string, facts: string, post: string): ClaimProblems {
  const numbers = new Set<string>();
  const tools = new Set<string>();
  for (const s of ownSentences(text)) {
    const aboutThem = ABOUT_THEM.test(s) && NOTICED.test(s);
    if (aboutThem || NOT_CLAIMED.test(s)) continue;
    for (const n of unknownNumbers(s, facts)) numbers.add(n);
    for (const t of unknownTools(s, facts)) tools.add(t);
  }
  for (const n of unknownNumbers(text, `${facts}\n${post}`)) numbers.add(n);
  for (const t of unknownTools(text, `${facts}\n${post}`)) tools.add(t);
  return { numbers: Array.from(numbers), tools: Array.from(tools) };
}
