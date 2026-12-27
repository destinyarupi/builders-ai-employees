// What a role tool gets from the engine and what it must provide.
import type { CustomToolSpec } from './claude';
import type { ProofTracker } from './proof';

export interface RoleToolContext {
  employeeId: string;
  chatId: number;
  // Set when the owner sent this draft back and the run is only here to rewrite it.
  draftId: number | null;
  // True once the run switched to the stronger model with deep_work.
  deep: boolean;
  proof: ProofTracker;
  markOutsideText: (source: string, content: string) => string;
  // Hands Claude a file next to the words of the answer, such as the owner's resume.
  attach?: (block: Record<string, unknown>) => void;
}

export interface RoleToolHandler {
  spec: CustomToolSpec;
  doing: (input: Record<string, unknown>) => string;
  run: (input: Record<string, unknown>, ctx: RoleToolContext) => Promise<string>;
}
