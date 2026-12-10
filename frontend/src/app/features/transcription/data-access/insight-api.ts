import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { catchError, map, Observable, of, switchMap } from 'rxjs';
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
        description: actionPoint.description,
      })),
      ...(response.tasks ?? []).map((task, idx) => ({
        id: `task-${idx}`,
        type: 'TASK' as const,
        text: task.title,
        description: task.description,
        assignee: task.assignee,
        dueDate: task.dueDate,
        priority: task.priority,
      })),
    ];
  }

  // with transcriptId != null the backend saves the extraction result
  processInsights(transcript: string, transcriptId?: string): Observable<Insight[]> {
    return this.http
      .post<InsightsResponse>(`${this.baseUrl}/extractions`, { transcript, transcriptId })
      .pipe(map((r) => this.toInsights(r)));
  }

  loadSaved(transcriptId: string): Observable<Insight[] | null> {
    return this.http.get<InsightsResponse>(`${this.baseUrl}/transcriptions/${transcriptId}`).pipe(
      map((response) => {
        const items = this.toInsights(response);
        return items.length > 0 ? items : null;
      }),
      catchError(() => of(null)),
    );
  }

  saveInsights(transcriptId: string, items: Insight[]): Observable<void> {
    const body = {
      actionPoints: items
        .filter((i) => i.type === 'ACTION_POINT')
        .map((i) => ({ title: i.text, description: i.description ?? null })),
      tasks: items
        .filter((i) => i.type === 'TASK')
        .map((i) => ({
          title: i.text,
          description: i.description ?? null,
          assignee: i.assignee ?? null,
          dueDate: i.dueDate ?? null,
          priority: i.priority ?? null,
        })),
    };
    return this.http.put<void>(`${this.baseUrl}/transcriptions/${transcriptId}/insights`, body);
  }

  loadOrExtract(transcriptId: string, text: string): Observable<Insight[]> {
    return this.loadSaved(transcriptId).pipe(
      switchMap((saved) => (saved ? of(saved) : this.processInsights(text, transcriptId))),
    );
  }
}

export function insightsErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 400) return 'La trascrizione non è valida o è troppo lunga.';
    if (error.status === 404) return 'Trascrizione non trovata.';
    if (error.status === 429) return 'Troppe richieste di estrazione, riprova tra poco.';
    if (error.status === 502) return 'Il servizio non è disponibile.';
    if (error.status === 0) return "Errore di rete durante l'estrazione degli action point e task.";
  }
  return 'Impossibile estrarre gli action points e/o i task.';
}
