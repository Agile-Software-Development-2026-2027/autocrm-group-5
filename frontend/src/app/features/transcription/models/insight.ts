export type InsightType = 'ACTION_POINT' | 'TASK';

export interface Insight {
  id: string;
  type: InsightType;
  text: string;
}

export type InsightsState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; items: Insight[] }
  | { status: 'error'; message: string };
