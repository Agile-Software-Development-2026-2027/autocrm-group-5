import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Subject, catchError, map, of, startWith, switchMap } from 'rxjs';
import { HubSpotDealSelector } from '../../components/hubspot-deal-selector/hubspot-deal-selector';
import { TranscriptApprovalApi } from '../../data-access/transcript-approval-api';
import { TranscriptionApi } from '../../data-access/transcription-api';
import { TranscriptListItem } from '../../models/transcription-job';

type TranscriptListState =
  | { readonly kind: 'loading' }
  | { readonly kind: 'error' }
  | { readonly kind: 'loaded'; readonly rows: readonly TranscriptListItem[] };

@Component({
  selector: 'app-transcript-list-page',
  imports: [RouterLink, HubSpotDealSelector],
  templateUrl: './transcript-list-page.html',
  styleUrl: './transcript-list-page.css',
})
export class TranscriptListPage {
  private readonly api = inject(TranscriptionApi);
  private readonly approvalApi = inject(TranscriptApprovalApi);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload = new Subject<void>();
  private readonly dealSelector = viewChild(HubSpotDealSelector);

  protected readonly sourceLabels = { MANUAL: 'Upload manuale', FIREFLIES: 'Fireflies' };
  protected readonly statusLabels = {
    processing: 'In elaborazione',
    done: 'Completata',
    failed: 'Fallita',
  };
  protected readonly state = toSignal(
    this.reload.pipe(
      startWith(undefined),
      switchMap(() =>
        this.api.listTranscripts().pipe(
          map((rows): TranscriptListState => ({ kind: 'loaded', rows })),
          catchError(() => of<TranscriptListState>({ kind: 'error' })),
          startWith<TranscriptListState>({ kind: 'loading' }),
        ),
      ),
    ),
    { requireSync: true },
  );
  protected readonly selectedIds = signal<ReadonlySet<string>>(new Set());
  private readonly selectableRows = computed(() => {
    const state = this.state();
    return state.kind === 'loaded' ? state.rows.filter(hasUsableTranscript) : [];
  });
  protected readonly hasSelectableRows = computed(() => this.selectableRows().length > 0);
  protected readonly selectedTranscripts = computed(() =>
    this.selectableRows()
      .filter(({ jobId }) => this.selectedIds().has(jobId))
      .map(({ jobId, transcript }) => ({ text: transcript, transcriptId: jobId })),
  );
  protected readonly busy = this.approvalApi.syncInProgress;
  protected readonly sendError = signal<string | null>(null);
  protected readonly sentNotes = signal<readonly string[]>([]);
  private readonly dealCode = computed(() => this.dealSelector()?.dealCode() ?? '');
  protected readonly canSend = computed(
    () => !this.busy() && !!this.dealCode().trim() && this.selectedTranscripts().length > 0,
  );


  protected delete(jobId: string): void {
    this.api.deleteTranscript(jobId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.reload.next(),
        error: () => {},
      });
  }

  protected retry(): void {
    this.reload.next();
  }

  protected toggleSelected(row: TranscriptListItem, checked: boolean): void {
    if (this.busy() || !hasUsableTranscript(row)) {
      return;
    }
    const ids = new Set(this.selectedIds());
    if (checked) {
      ids.add(row.jobId);
    } else {
      ids.delete(row.jobId);
    }
    this.selectedIds.set(ids);
  }

  protected send(event: Event): void {
    event.preventDefault();
    if (!this.canSend()) {
      return;
    }
    this.sendError.set(null);
    this.sentNotes.set([]);
    this.approvalApi
      .syncFromList({ dealCode: this.dealCode(), transcripts: this.selectedTranscripts() })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: ({ noteIds }) => {
          this.sentNotes.set(noteIds);
          this.selectedIds.set(new Set());
        },
        error: (error: unknown) => this.sendError.set(listSyncErrorMessage(error)),
      });
  }

  protected unavailableReason(row: TranscriptListItem): string | null {
    switch (row.status) {
      case 'processing':
        return 'Il testo sarà disponibile al termine dell’elaborazione.';
      case 'failed':
        return 'La trascrizione non è riuscita.';
      case 'done':
        return hasUsableTranscript(row) ? null : 'Testo non disponibile.';
    }
  }
}

function hasUsableTranscript(
  row: TranscriptListItem,
): row is TranscriptListItem & { readonly transcript: string } {
  return row.status === 'done' && !!row.transcript?.trim();
}

function listSyncErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 400) {
    const detail = error.error?.error;
    if (typeof detail === 'string' && detail.startsWith('No deal found with code:')) {
      return 'Deal non trovato. Controlla il nome o l’ID oppure scegli un deal dal menu.';
    }
    if (typeof detail === 'string' && detail.startsWith('Multiple deals found with code:')) {
      return 'Più deal hanno questo nome. Usa il Deal ID oppure scegli un deal dal menu.';
    }
  }
  return 'Impossibile confermare l’invio. Verifica quali note sono state create in HubSpot prima di riprovare.';
}
