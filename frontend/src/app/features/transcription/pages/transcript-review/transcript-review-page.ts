import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  Signal,
  signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranscriptEditor } from '../../components/transcript-editor/transcript-editor';
import { TranscriptReviewActions } from '../../components/transcript-review-actions/transcript-review-actions';
import { TranscriptionSession } from '../../data-access/transcription-session';
import { TranscriptSource } from '../../models/transcript-source';
import { InsightsPreview } from '../../components/insights-preview/insights-preview';
import { InsightsApi, insightsErrorMessage } from '../../data-access/insight-api';
import { Insight, InsightsState } from '../../models/insight';
import { Subscription } from 'rxjs/internal/Subscription';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject } from 'rxjs/internal/Subject';
import { debounceTime, distinctUntilChanged, map } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

interface ReviewDraft {
  readonly id: string;
  readonly originalText: string;
  readonly text: string;
}

@Component({
  selector: 'app-transcript-review-page',
  standalone: true,
  imports: [TranscriptEditor, TranscriptReviewActions, RouterLink, InsightsPreview],
  templateUrl: './transcript-review-page.html',
  styleUrl: './transcript-review-page.css',
})
export class TranscriptReviewPage {
  readonly transcript = input<TranscriptSource | null>(null);
  readonly loadError = input<string | null>(null);
  readonly actionsEnabled = input(false);
  readonly showHeader = input(true);
  private readonly session = inject(TranscriptionSession);
  private readonly discardedId = signal<string | null>(null);
  private readonly destroyRef = inject(DestroyRef);

  // insights
  private readonly insightApi: InsightsApi = inject(InsightsApi);

  private insightsSubscription?: Subscription;
  private readonly insightsState: WritableSignal<InsightsState> = signal<InsightsState>({
    status: 'idle',
  });

  protected readonly insights: Signal<Insight[]> = computed(() => {
    const currentState = this.insightsState();
    return currentState.status === 'success' ? currentState.items : [];
  });
  protected readonly insightsLoading: Signal<boolean> = computed(
    () => this.insightsState().status === 'loading',
  );
  protected readonly insightsError: Signal<string | null> = computed(() => {
    const s = this.insightsState();
    return s.status === 'error' ? s.message : null;
  });

  protected readonly hasValidTranscript = computed(() => {
    const text = this.draftText();
    return text !== null && text.trim().length > 0;
  });
  // -

  private readonly textChanges$ = new Subject<TranscriptSource>();

  constructor() {
    effect(() => {
      const t = this.transcript();
      if (t) {
        untracked(() => this.onTranscriptReady(t));
      }
    });

    this.textChanges$
      .pipe(
        debounceTime(1000),
        map((value) => {
          return {
            ...value,
            text: value.text.trim(),
          };
        }),
        distinctUntilChanged(
          (previous, current) => previous.id === current.id && previous.text === current.text,
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((transcriptSource) => {
        this.onDebouncedTextChange(transcriptSource);
      });

    this.destroyRef.onDestroy(() => this.insightsSubscription?.unsubscribe());
  }

  private loadInsights(source: TranscriptSource, forceExtraction = false): void {
    this.insightsSubscription?.unsubscribe();

    if (!source.text.trim()) {
      this.insightsState.set({ status: 'idle' });
      return;
    }

    this.insightsState.set({ status: 'loading' });

    const insights$ = forceExtraction
      ? this.insightApi.processInsights(source.text, source.id)
      : this.insightApi.loadOrExtract(source.id, source.text);

    this.insightsSubscription = insights$.subscribe({
      next: (items) => this.insightsState.set({ status: 'success', items }),
      error: (err: HttpErrorResponse) =>
        this.insightsState.set({ status: 'error', message: insightsErrorMessage(err) }),
    });
  }

  private onTranscriptReady(transcriptSource: TranscriptSource): void {
    this.loadInsights(transcriptSource);
  }

  private readonly draft = linkedSignal<TranscriptSource | null, ReviewDraft | null>({
    source: this.transcript,
    computation: (source, previous) => {
      const current = previous?.value;
      const decision =
        this.actionsEnabled() && current ? this.session.decisionFor(current.id) : null;

      if (decision?.kind === 'discarded' && (!source || source.id === current?.id)) {
        return null;
      }

      // Dopo l'invio la sessione contiene lo snapshot effettivamente approvato,
      // anche se la pagina è stata riaperta durante la richiesta.
      if (decision?.kind === 'approved' && source && current && source.id === current.id) {
        return { ...current, text: source.text };
      }

      // Le nuove risposte della stessa sorgente non sovrascrivono le correzioni.
      // Anche una sorgente temporaneamente assente conserva la bozza modificata.
      if (
        current &&
        (current.text !== current.originalText ||
          decision?.kind === 'approved' ||
          (this.actionsEnabled() && this.session.approvalInProgress() === current.id)) &&
        (!source || source.id === current.id)
      ) {
        return current;
      }

      return source ? { id: source.id, originalText: source.text, text: source.text } : null;
    },
  });

  readonly draftText = computed(() => this.draft()?.text ?? null);
  readonly transcriptId = computed(() => this.draft()?.id ?? null);
  readonly isDirty = computed(() => {
    const draft = this.draft();
    return draft !== null && draft.text !== draft.originalText;
  });

  protected readonly isDiscarded = computed(
    () =>
      this.discardedId() !== null &&
      (!this.transcript() || this.transcript()?.id === this.discardedId()),
  );
  protected readonly editorLocked = computed(
    () =>
      this.actionsEnabled() &&
      (this.session.approvalInProgress() !== null ||
        this.session.decisionFor(this.transcriptId())?.kind === 'approved'),
  );

  protected onDiscarded(jobId: string): void {
    this.draft.set(null);
    this.discardedId.set(jobId);
  }

  protected onTextChange(text: string): void {
    if (this.editorLocked()) {
      return;
    }

    const currentDraft: ReviewDraft | null = this.draft();
    if (!currentDraft) return;

    this.draft.update((draft) => (draft ? { ...draft, text } : null));

    this.textChanges$.next({ id: currentDraft.id, text });
  }

  private onDebouncedTextChange(transcriptSource: TranscriptSource): void {
    // the text has changed and the saved insights are obsolete, it re-extracts (the backend resaves)
    this.loadInsights(transcriptSource, true);
  }

  protected onInsightsChange(items: Insight[]): void {
    this.insightsState.set({ status: 'success', items });

    const id = this.transcriptId();
    if (!id) return;

    this.insightApi
      .saveInsights(id, items)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: (err) => console.error('Salvataggio insight fallito', err) });
  }
}
