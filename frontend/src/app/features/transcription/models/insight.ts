export type InsightType = 'ACTION_POINT' | 'TASK';

export interface Insight {
  id: string;
  type: InsightType;
  text: string;
}
