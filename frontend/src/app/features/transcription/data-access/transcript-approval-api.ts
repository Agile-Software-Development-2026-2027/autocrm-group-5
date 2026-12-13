import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import {
  Observable,
  TimeoutError,
  catchError,
  defer,
  finalize,
  map,
  of,
  shareReplay,
  tap,
  timeout,
} from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api-base-url';
import {
  HubSpotDeal,
  TranscriptApprovalRequest,
  TranscriptApprovalResponse,
  TranscriptListSyncRequest,
  TranscriptListSyncResponse,
} from '../models/transcript-approval';
import { TRANSCRIPT_APPROVAL_CONFIG } from './transcript-approval.config';
import { TranscriptionSession } from './transcription-session';

export class TranscriptApprovalError extends Error {}

export type DealListResult =
  | { readonly status: 'error' }
  | { readonly status: 'loaded'; readonly deals: readonly HubSpotDeal[] };

export const REVIEW_DEALS = new InjectionToken<Observable<DealListResult>>('Review deals');

export function loadDealList(): Observable<DealListResult> {
  return inject(TranscriptApprovalApi)
    .listDeals()
    .pipe(
      map((deals): DealListResult => ({ status: 'loaded', deals })),
      catchError(() => of<DealListResult>({ status: 'error' })),
    );
}

@Injectable({ providedIn: 'root' })
export class TranscriptApprovalApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL).replace(/\/+$/, '');
  private readonly config = inject(TRANSCRIPT_APPROVAL_CONFIG);
  private readonly session = inject(TranscriptionSession);
  private readonly listSyncPending = signal(false);
  readonly syncInProgress = computed(
    () => this.listSyncPending() || this.session.approvalInProgress() !== null,
  );

  listDeals(): Observable<readonly HubSpotDeal[]> {
    return this.http
      .get<readonly HubSpotDeal[]>(`${this.baseUrl}/hubspot/deals`)
      .pipe(timeout(this.config.timeoutMs));
  }

  approve(
    jobId: string,
    payload: TranscriptApprovalRequest,
  ): Observable<TranscriptApprovalResponse> {
    const request: TranscriptApprovalRequest = {
      dealCode: payload.dealCode,
      text: payload.text,
      transcriptId: jobId,
    };

    return defer(() => {
      if (!request.dealCode.trim()) {
        throw new TranscriptApprovalError('Inserisci il Deal Code prima di approvare.');
      }
      if (!request.text.trim()) {
        throw new TranscriptApprovalError(
          'La trascrizione è vuota. Inserisci il testo prima di approvare.',
        );
      }
      if (this.listSyncPending() || !this.session.beginApproval(jobId)) {
        throw new TranscriptApprovalError(
          'Questa trascrizione non è disponibile per una nuova approvazione.',
        );
      }

      return this.postSync(request).pipe(
        map((body): TranscriptApprovalResponse => ({
          status: 'success',
          dealId: optionalId(body['dealId']),
          noteId: optionalId(body['noteId']),
        })),
        tap((response) => this.session.completeApproval(jobId, response, request.text)),
        finalize(() => this.session.endApproval(jobId)),
      );
    }).pipe(
      // La richiesta già avviata continua se la UI viene distrutta: l'esito resta nella sessione.
      // Non usare retry: una seconda richiesta potrebbe creare una nota duplicata.
      shareReplay({ bufferSize: 1, refCount: false }),
    );
  }

  syncFromList(payload: TranscriptListSyncRequest): Observable<TranscriptListSyncResponse> {
    const request: TranscriptListSyncRequest = {
      dealCode: payload.dealCode,
      transcripts: payload.transcripts.map(({ text, transcriptId }) => ({ text, transcriptId })),
    };

    return defer(() => {
      if (this.syncInProgress()) {
        throw new TranscriptApprovalError('È già in corso un invio a HubSpot.');
      }
      if (
        !request.dealCode.trim() ||
        !request.transcripts.length ||
        request.transcripts.some(({ text }) => !text.trim())
      ) {
        throw new TranscriptApprovalError('Indica un deal e seleziona almeno una trascrizione.');
      }
      this.listSyncPending.set(true);
      return this.postSync(request).pipe(
        map((body): TranscriptListSyncResponse => {
          const noteIds: unknown = body['noteIds'];
          if (
            !Array.isArray(noteIds) ||
            noteIds.length !== request.transcripts.length ||
            !noteIds.every((id): id is string => optionalId(id) !== undefined)
          ) {
            throw new TranscriptApprovalError('Il backend ha restituito una risposta incompleta.');
          }
          return { noteIds };
        }),
        finalize(() => this.listSyncPending.set(false)),
      );
    }).pipe(shareReplay({ bufferSize: 1, refCount: false }));
  }

  private postSync(
    request: TranscriptApprovalRequest | TranscriptListSyncRequest,
  ): Observable<Record<string, unknown>> {
    return this.http.post<unknown>(`${this.baseUrl}${this.config.endpoint}`, request).pipe(
      timeout(this.config.timeoutMs),
      map((response) => {
        if (
          typeof response !== 'object' ||
          response === null ||
          !('status' in response) ||
          response.status !== 'success'
        ) {
          throw new TranscriptApprovalError(
            "Il backend ha restituito una risposta incompleta. L'esito non è verificabile: controlla che la nota non sia già stata creata prima di riprovare.",
          );
        }
        return response as Record<string, unknown>;
      }),
    );
  }
}

function optionalId(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

export function transcriptApprovalErrorMessage(error: unknown): string {
  if (error instanceof TranscriptApprovalError) {
    return error.message;
  }
  if (error instanceof TimeoutError) {
    return "Tempo di attesa superato. L'esito non è confermato: verifica la nota prima di riprovare.";
  }
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) {
      return "Errore di rete durante l'approvazione. L'esito non è confermato: verifica la nota prima di riprovare.";
    }
    const detail = typeof error.error?.error === 'string' ? error.error.error.trim() : '';
    if (error.status === 400) {
      return detail
        ? `Approvazione rifiutata: ${detail}`
        : 'Il backend ha rifiutato l’approvazione. Controlla Deal Code e testo.';
    }
    return detail
      ? `Errore del backend: ${detail} Verifica l'esito prima di riprovare.`
      : "Il backend non ha completato l'approvazione. Verifica l'esito prima di riprovare.";
  }
  return "Impossibile confermare l'approvazione. Verifica l'esito prima di riprovare.";
}
