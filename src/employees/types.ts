export type DayCode = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';

export interface SetupQuestion {
  key: string;
  label: string;
  suggested: string;
  skipNote: string;
  multiline?: boolean;
  inputType?: 'text' | 'textarea' | 'number' | 'timezone' | 'employee_select' | 'employee_names';
}

export interface RoutineSpec {
  key: string;
  name: string;
  about: string;
  days: DayCode[];
  time: string;
  comingLater?: string;
}

export interface NoteLimit {
  maxChars: number;
  maxCount: number;
  label: string;
}

export interface EmployeeDefinition {
  id: string;
  defaultTitle: string;
  shortRole: string;
  whatItBrings: string;
  whatOwnerDoes: string;
  avatar: string;
  recommendedFirst?: boolean;
  needsAccounts: string;
  skills: string[];
  tools: string[];
  routines: RoutineSpec[];
  setupQuestions: SetupQuestion[];
  // Shown above the questions, for things the owner is responsible for.
  setupNote?: { text: string; links: Array<{ label: string; url: string }> };
  noteLimits: Record<string, NoteLimit>;
  workTable?: 'research' | 'outreach' | 'jobs' | 'posts';
  supportsOwnerUpdates?: boolean;
}

export const COMMON_NOTE_LIMITS: Record<string, NoteLimit> = {
  lesson: { maxChars: 500, maxCount: 60, label: 'Lessons from your edits' },
  answer: { maxChars: 2600, maxCount: 60, label: 'Your answers' },
};
