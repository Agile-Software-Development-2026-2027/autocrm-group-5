export interface HubSpotDeal {
  readonly dealId: string;
  readonly dealName: string | null;
  readonly dealStage: string | null;
}

export interface TranscriptApprovalRequest {
  readonly dealCode: string;
  readonly text: string;
}

export interface TranscriptApprovalResponse {
  readonly status: 'success';
  readonly dealId?: string;
  readonly noteId?: string;
}

export interface TranscriptListSyncRequest {
  readonly dealCode: string;
  readonly transcripts: readonly { readonly text: string }[];
}

export interface TranscriptListSyncResponse {
  readonly noteIds: readonly string[];
}

export type TranscriptDecision =
  | { readonly kind: 'approved'; readonly response: TranscriptApprovalResponse }
  | { readonly kind: 'discarded' };
