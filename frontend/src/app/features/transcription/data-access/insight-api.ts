import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { delay, mergeMap, Observable, of, throwError, timer } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api-base-url';
import { Insight } from '../models/insight';

@Injectable({ providedIn: 'root' })
export class InsightsApi {
  USE_MOCK = true;
  MOCK_FAILS = false;

  MOCK_INSIGHTS: Insight[] = [
    { id: '0', type: 'TASK', text: 'Complete project documentation' },
    { id: '1', type: 'TASK', text: 'Review pending requirements' },
    { id: '2', type: 'TASK', text: 'Update user interface' },
    { id: '3', type: 'TASK', text: 'Fix reported bugs' },
    { id: '4', type: 'TASK', text: 'Write unit tests' },
    { id: '5', type: 'TASK', text: 'Implement authentication' },
    { id: '6', type: 'TASK', text: 'Optimize application performance' },
    { id: '7', type: 'TASK', text: 'Refactor existing components' },
    { id: '8', type: 'TASK', text: 'Review pull requests' },
    { id: '9', type: 'TASK', text: 'Prepare project release' },

    { id: '10', type: 'ACTION_POINT', text: 'Schedule a team meeting' },
    { id: '11', type: 'ACTION_POINT', text: 'Contact the project manager' },
    { id: '12', type: 'ACTION_POINT', text: 'Share project updates' },
    { id: '13', type: 'ACTION_POINT', text: 'Assign tasks to team members' },
    { id: '14', type: 'ACTION_POINT', text: 'Define project priorities' },
    { id: '15', type: 'ACTION_POINT', text: 'Set deadlines for pending tasks' },
    { id: '16', type: 'ACTION_POINT', text: 'Collect stakeholder feedback' },
    { id: '17', type: 'ACTION_POINT', text: 'Document meeting decisions' },
    { id: '18', type: 'ACTION_POINT', text: 'Follow up on open issues' },
    { id: '19', type: 'ACTION_POINT', text: 'Send final project report' },
  ];

  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_BASE_URL).replace(/\/+$/, '');

  processInsights(transcriptionId: string, text: string): Observable<Insight[]> {
    if (this.USE_MOCK) {
      const delay_ms: number = 2000;
      return this.MOCK_FAILS
        ? timer(delay_ms).pipe(
            mergeMap(() => throwError(() => new HttpErrorResponse({ status: 500 }))),
          )
        : of(this.MOCK_INSIGHTS).pipe(delay(delay_ms));
    }

    return this.http.post<Insight[]>(`${this.baseUrl}/api/other/${transcriptionId}`, { text });
  }
}

export function insightsErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 404) return 'Action points e/o task non trovati per questa trascrizione.';
    if (error.status === 502) return 'Il servizio non è disponibile.';
    if (error.status === 0) return "Errore di rete durante l'estrazione degli action point e task.";
  }
  return 'Impossibile estrarre gli action points e/o i task.';
}
