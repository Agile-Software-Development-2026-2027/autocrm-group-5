import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, distinctUntilChanged, map, of, startWith, switchMap } from 'rxjs';
import { TranscriptionApi } from '../../data-access/transcription-api';
import { TranscriptSource } from '../../models/transcript-source';
import { TranscriptReviewPage } from './transcript-review-page';

type StoredReviewState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'loaded'; readonly transcript: TranscriptSource }
  | { readonly kind: 'error'; readonly message: string };

@Component({
  selector: 'app-stored-transcript-review-route',
  imports: [RouterLink, TranscriptReviewPage],
  template: `
    <header class="page-header">
      <a class="back-link" routerLink="/transcriptions">Torna alle trascrizioni</a>
      <h1>Transcript Review</h1>
    </header>
    @let result = state();
    @switch (result.kind) {
      @case ('loading') {
        <p role="status">Caricamento della trascrizione…</p>
      }
      @case ('loaded') {
        <app-transcript-review-page [showHeader]="false" [transcript]="result.transcript" />
      }
      @case ('error') {
        <p class="error" role="alert">{{ result.message }}</p>
      }
    }
  `,
  styles: `
    .back-link {
      display: inline-block;
      margin-bottom: 1rem;
    }
    .error {
      padding: 1rem 1.25rem;
      border: 1px solid var(--color-line);
      border-radius: var(--radius-card);
      background: var(--color-danger-soft);
      color: var(--color-danger);
    }
  `,
})
export class StoredTranscriptReviewRoute {
  private readonly api = inject(TranscriptionApi);
  private readonly route = inject(ActivatedRoute);

  protected readonly state = toSignal(
    this.route.paramMap.pipe(
      map((params) => params.get('jobId')!),
      distinctUntilChanged(),
      switchMap((jobId) =>
        this.api.getStatus(jobId).pipe(
          map((job): StoredReviewState =>
            job.status === 'done' && job.transcript.trim()
              ? { kind: 'loaded', transcript: { id: job.jobId, text: job.transcript } }
              : { kind: 'error', message: 'Il testo di questa trascrizione non è disponibile.' },
          ),
          catchError((error: unknown) =>
            of<StoredReviewState>({
              kind: 'error',
              message:
                error instanceof HttpErrorResponse && error.status === 404
                  ? 'La trascrizione richiesta non è più disponibile.'
                  : 'Impossibile caricare la trascrizione.',
            }),
          ),
          startWith<StoredReviewState>({ kind: 'loading' }),
        ),
      ),
    ),
    { initialValue: { kind: 'loading' } as const },
  );
}
