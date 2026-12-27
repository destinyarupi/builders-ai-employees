import { COMMON_NOTE_LIMITS } from './types';
import type { EmployeeDefinition } from './types';

export const researcher: EmployeeDefinition = {
  id: 'researcher',
  defaultTitle: 'Product Researcher',
  shortRole: 'Weekly problems with proof and a build plan',
  whatItBrings: 'One problem worth solving each week, with proof and a build brief',
  whatOwnerDoes: 'Build it, later, or no',
  avatar: '/avatars/researcher.webp',
  recommendedFirst: true,
  needsAccounts: 'No outside accounts needed. Reads official public APIs (Hacker News and Stack Exchange) and searches the web.',
  skills: ['problem-research'],
  tools: ['search_forums', 'save_finding', 'list_findings', 'read_finding', 'update_finding'],
  routines: [
    {
      key: 'watch',
      name: 'Check the watchlist',
      about: 'Checks saved rivals, products, and topics for price changes, new features, or bad reviews.',
      days: ['mon'],
      time: '08:00',
    },
    {
      key: 'research',
      name: 'One full report',
      about: 'Finds one problem people would pay to solve, with opened proof links and a build brief.',
      days: ['fri'],
      time: '08:00',
    },
  ],
  noteLimits: {
    ...COMMON_NOTE_LIMITS,
    watch: { maxChars: 400, maxCount: 8, label: 'Watchlist' },
  },
  workTable: 'research',
  setupQuestions: [
    {
      key: 'audience',
      label: 'Whose problems should it look at?',
      suggested: 'Anyone, as long as AI, a small web tool, or an automation can solve the problem.',
      skipNote: 'Without this, it searches broadly across small businesses and solo builders.',
      multiline: true,
    },
    {
      key: 'off_limits',
      label: 'What topics or industries are off limits?',
      suggested: 'Health, banking, crypto, gambling, and adult.',
      skipNote: 'Without this, it will only avoid illegal or harmful topics.',
    },
    {
      key: 'product_types',
      label: 'What kinds of product do you want to build?',
      suggested: 'Small web tools, AI agents, browser extensions, and automation templates. No phone apps at first.',
      skipNote: 'Without this, it may suggest products outside your preferred stack.',
      multiline: true,
    },
    {
      key: 'v1_time',
      label: 'How long may a first version take?',
      suggested: 'Two weeks at most.',
      skipNote: 'Without this, the default two-week cap applies to every Build verdict.',
    },
    {
      key: 'running_cost',
      label: 'What may it cost to run before the first paying customer?',
      suggested: '$20 a month at most.',
      skipNote: 'Without this, the default $20 a month running-cost bar applies.',
    },
    {
      key: 'monetization',
      label: 'How do you want to earn from it?',
      suggested: 'Propose a starting price based on what people already pay today.',
      skipNote: 'Without this, it recommends a simple monthly subscription price.',
    },
    {
      key: 'validation_style',
      label: 'Do you build right away, or first find people who say they would pay?',
      suggested: 'Build a small first version right away when proof is strong.',
      skipNote: 'Without this, build briefs focus on shipping a small version one.',
    },
    {
      key: 'first_idea',
      label: 'Which idea of your own should it research first?',
      suggested: '',
      skipNote: 'Skip to let it find a fresh problem from public APIs and web search.',
      multiline: true,
    },
    {
      key: 'own_annoyances',
      label: 'What annoys you in your own work every week?',
      suggested: '',
      skipNote: 'Skip if you only want problems found from outside users.',
      multiline: true,
    },
  ],
};
