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
  viewChild,
  WritableSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranscriptEditor } from '../../components/transcript-editor/transcript-editor';
import { TranscriptReviewActions } from '../../components/transcript-review-actions/transcript-review-actions';
import { TranscriptionSession } from '../../data-access/transcription-session';
import { TranscriptSource } from '../../models/transcript-source';
import { InsightsPreview } from '../../components/insights-preview/insights-preview';
import { InsightsApi, insightsErrorMessage, toAvailableDeals } from '../../data-access/insight-api';
import {
  REVIEW_DEALS,
  TranscriptApprovalApi,
  loadDealList,
} from '../../data-access/transcript-approval-api';
import { Insight, InsightsResult, InsightsState, SuggestedDeal } from '../../models/insight';
import { HttpErrorResponse } from '@angular/common/http';
import {
  EMPTY,
  Subject,
  Subscription,
  catchError,
  debounceTime,
  filter,
  shareReplay,
  switchMap,
  take,
} from 'rxjs';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';

interface ReviewDraft {
  readonly id: string;
  readonly originalText: string;
  readonly text: string;
}

type ReviewSnapshot = TranscriptSource & { readonly revision: number };

@Component({
  selector: 'app-transcript-review-page',
  standalone: true,
  imports: [TranscriptEditor, TranscriptReviewActions, RouterLink, InsightsPreview],
  providers: [
    {
      provide: REVIEW_DEALS,
      useFactory: () => loadDealList().pipe(shareReplay({ bufferSize: 1, refCount: true })),
    },
  ],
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
  private readonly reviewDeals$ = inject(REVIEW_DEALS);
  private readonly syncInProgress = inject(TranscriptApprovalApi).syncInProgress;
  private readonly reviewActions = viewChild(TranscriptReviewActions);
  private readonly suggestionRevision = signal(0);
  private readonly suggestion = signal<{ source: ReviewSnapshot; deal: SuggestedDeal } | null>(
    null,
  );
  private suggestionSubscription?: Subscription;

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

  private readonly textChanges$ = new Subject<ReviewSnapshot>();
  private lastDebouncedSource?: ReviewSnapshot;
  private readonly reviewSource = computed(() => this.transcript(), {
    equal: (a, b) => a?.id === b?.id && a?.text.trim() === b?.text.trim(),
  });

  constructor() {
    effect(() => {
      const source = this.actionsEnabled() ? this.reviewSource() : this.transcript();
      untracked(() => {
        this.invalidateSuggestion();
        if (source) this.loadInsights(source);
      });
    });

    this.textChanges$
      .pipe(debounceTime(1000), takeUntilDestroyed(this.destroyRef))
      .subscribe((source) => this.onDebouncedTextChange(source));

    this.destroyRef.onDestroy(() => {
      this.insightsSubscription?.unsubscribe();
      this.suggestionSubscription?.unsubscribe();
    });
  }

  private loadInsights(source: TranscriptSource, forceExtraction = false): void {
    this.insightsSubscription?.unsubscribe();

    if (!source.text.trim()) {
      this.insightsState.set({ status: 'idle' });
      return;
    }

    this.insightsState.set({ status: 'loading' });

    const snapshot = { ...source, text: source.text.trim(), revision: this.suggestionRevision() };
    const insights$ = forceExtraction
      ? this.insightApi.processInsights(source.text, source.id, this.availableDeals())
      : this.insightApi.loadOrExtract(source.id, source.text, this.availableDeals);

    this.insightsSubscription = insights$.subscribe({
      next: (result) => {
        this.insightsState.set({ status: 'success', items: result.items });
        if (this.actionsEnabled() && this.isCurrentDraft(snapshot)) {
          this.updateSuggestion(snapshot, result);
        }
      },
      error: (err: HttpErrorResponse) =>
        this.insightsState.set({ status: 'error', message: insightsErrorMessage(err) }),
    });
  }

  private isCurrentDraft(source: ReviewSnapshot): boolean {
    return (
      this.transcriptId() === source.id &&
      this.draftText()?.trim() === source.text &&
      (!this.actionsEnabled() || source.revision === this.suggestionRevision())
    );
  }

  private onDebouncedTextChange(source: ReviewSnapshot): void {
    if (!this.isCurrentDraft(source)) return;
    const previous = this.lastDebouncedSource;
    this.lastDebouncedSource = source;
    if (previous?.id === source.id && previous.text === source.text) {
      // Returning to the last extracted text can need a fresh suggestion, without another save.
      if (this.actionsEnabled() && previous.revision !== source.revision && source.text) {
        this.requestSuggestion(source);
      }
      return;
    }
    this.loadInsights(source, true);
  }

  private invalidateSuggestion(): void {
    this.suggestionRevision.update((revision) => revision + 1);
    this.suggestionSubscription?.unsubscribe();
    this.suggestion.set(null);
  }

  private updateSuggestion(source: ReviewSnapshot, result: InsightsResult): void {
    this.suggestion.set(result.suggestedDeal ? { source, deal: result.suggestedDeal } : null);
    if (!result.requestedSuggestion) this.requestSuggestion(source);
  }

  private requestSuggestion(source: ReviewSnapshot): void {
    if (this.session.decisionFor(source.id)) return;
    this.suggestionSubscription?.unsubscribe();
    this.suggestionSubscription = this.reviewDeals$
      .pipe(
        take(1),
        switchMap((list) => {
          const candidates = list.status === 'loaded' ? toAvailableDeals(list.deals) : [];
          return candidates.length && this.isCurrentDraft(source)
            ? this.insightApi.suggestDeal(source.text, candidates)
            : EMPTY;
        }),
        catchError(() => EMPTY),
      )
      .subscribe((deal) => {
        if (deal && this.isCurrentDraft(source)) this.suggestion.set({ source, deal });
      });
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
  private readonly hasHubSpotActions = computed(
    () => this.actionsEnabled() && this.transcriptId() !== null,
  );
  private readonly dealList = toSignal(
    toObservable(this.hasHubSpotActions).pipe(
      filter(Boolean),
      take(1),
      switchMap(() => this.reviewDeals$),
    ),
  );
  private readonly availableDeals = computed(() => {
    const list = this.dealList();
    return this.hasHubSpotActions() && list?.status === 'loaded'
      ? toAvailableDeals(list.deals)
      : [];
  });
  protected readonly suggestedDeal = computed(() => {
    const suggestion = this.suggestion();
    return suggestion &&
      this.isCurrentDraft(suggestion.source) &&
      this.transcript()?.id === suggestion.source.id &&
      this.availableDeals().some(({ id }) => id === suggestion.deal.dealId)
      ? suggestion.deal
      : null;
  });
  protected readonly dealApplicationDisabled = computed(
    () => this.syncInProgress() || this.editorLocked() || !this.reviewActions(),
  );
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
    this.invalidateSuggestion();
    this.draft.set(null);
    this.discardedId.set(jobId);
  }

  protected onTextChange(text: string): void {
    if (this.editorLocked()) {
      return;
    }

    const currentDraft: ReviewDraft | null = this.draft();
    if (!currentDraft) return;

    const normalizedText = text.trim();
    if (this.actionsEnabled() && currentDraft.text.trim() !== normalizedText) {
      this.invalidateSuggestion();
    }
    this.draft.set({ ...currentDraft, text });
    this.textChanges$.next({
      id: currentDraft.id,
      text: normalizedText,
      revision: this.actionsEnabled() ? this.suggestionRevision() : 0,
    });
  }

  protected applySuggestedDeal(dealId: string): void {
    if (!this.dealApplicationDisabled() && this.suggestedDeal()?.dealId === dealId) {
      this.reviewActions()?.applySuggestedDeal(dealId);
    }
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
