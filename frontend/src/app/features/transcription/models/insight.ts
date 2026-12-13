export type InsightType = 'ACTION_POINT' | 'TASK';

export interface Insight {
  id: string;
  type: InsightType;
  text: string;
  description?: string | null;
  assignee?: string | null;
  dueDate?: string | null;
  priority?: string | null;
}

export interface InsightsResponse {
  actionPoints: { title: string; description: string | null }[];
  tasks: {
    title: string;
    description: string | null;
    assignee: string | null;
    dueDate: string | null;
    priority: string | null;
  }[];
  language?: string | null;
  model?: string | null;
  suggestedDeal?: SuggestedDeal | null;
}

export interface SuggestedDeal {
  readonly dealId: string;
  readonly dealName: string;
}

export interface AvailableDeal {
  readonly id: string;
  readonly name: string;
}

export interface InsightsResult {
  readonly items: Insight[];
  readonly suggestedDeal: SuggestedDeal | null;
  readonly requestedSuggestion: boolean;
}

export type InsightsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; items: Insight[] }
  | { status: 'error'; message: string };
