import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { delay, map, mergeMap, Observable, of, throwError, timer } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api-base-url';
import { Insight, InsightsResponse } from '../models/insight';

@Injectable({ providedIn: 'root' })
export class InsightsApi {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  private toInsights(response: InsightsResponse): Insight[] {
    return [
      ...(response.actionPoints ?? []).map((actionPoint, idx) => ({
        id: `action-point-${idx}`,
        type: 'ACTION_POINT' as const,
        text: actionPoint.title,
      })),
      ...(response.tasks ?? []).map((task, idx) => ({
        id: `task-${idx}`,
        type: 'TASK' as const,
        text: task.title,
      })),
    ];
  }

  processInsights(transcript: string): Observable<Insight[]> {
    return this.http
      .post<InsightsResponse>(`${this.baseUrl}/extractions`, { transcript: transcript })
      .pipe(map((response) => this.toInsights(response)));
  }
}

export function insightsErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 400) return 'La trascrizione non è valida o è troppo lunga.';
    if (error.status === 429) return 'Troppe richieste di estrazione, riprova tra poco.';
    if (error.status === 502) return 'Il servizio non è disponibile.';
    if (error.status === 0) return "Errore di rete durante l'estrazione degli action point e task.";
  }
  return 'Impossibile estrarre gli action points e/o i task.';
}
