import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, map, of } from 'rxjs';
import { TranscriptApprovalApi } from '../../data-access/transcript-approval-api';
import { HubSpotDeal } from '../../models/transcript-approval';

type DealDestination = { readonly source: 'manual' | 'dropdown'; readonly code: string };
type DealListState =
  | { readonly status: 'loading' | 'error' }
  | { readonly status: 'loaded'; readonly deals: readonly HubSpotDeal[] };

@Component({
  selector: 'app-hubspot-deal-selector',
  templateUrl: './hubspot-deal-selector.html',
  styleUrl: './hubspot-deal-selector.css',
})
export class HubSpotDealSelector {
  readonly idPrefix = input('review');
  readonly resetKey = input<string>();
  readonly disabled = input(false);
  readonly validationError = input<string | null>(null);
  readonly changed = output<void>();

  private readonly destination = linkedSignal<string | undefined, DealDestination>({
    source: this.resetKey,
    computation: () => ({ source: 'manual', code: '' }),
  });
  readonly dealCode = computed(() => this.destination().code);
  protected readonly selectedDealId = computed(() => {
    const destination = this.destination();
    return destination.source === 'dropdown' ? destination.code : '';
  });
  protected readonly dealList = toSignal(
    inject(TranscriptApprovalApi)
      .listDeals()
      .pipe(
        map((deals): DealListState => ({ status: 'loaded', deals })),
        catchError(() => of<DealListState>({ status: 'error' })),
      ),
    { initialValue: { status: 'loading' } as const },
  );

  protected onDealSelected(dealId: string): void {
    this.destination.set({ source: 'dropdown', code: dealId });
    this.changed.emit();
  }

  protected onDealCodeInput(value: string): void {
    this.destination.set({ source: 'manual', code: value });
    this.changed.emit();
  }
}
