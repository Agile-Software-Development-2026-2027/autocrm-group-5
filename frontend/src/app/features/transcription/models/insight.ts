export type InsightType = 'ACTION_POINT' | 'TASK';

export interface Insight {
  id: string;
  type: InsightType;
  text: string;
}

export interface InsightsResponse {
  actionPoints: { title: string; description: string }[] | null;
  tasks:
    | { title: string; description: string; assignee: string; dueDate: string; priority: string }[]
    | null;
  language: string;
  model: string;
}

export type InsightsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; items: Insight[] }
  | { status: 'error'; message: string };
