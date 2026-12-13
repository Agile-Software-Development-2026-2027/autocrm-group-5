import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  DealListResult,
  REVIEW_DEALS,
  loadDealList,
} from '../../data-access/transcript-approval-api';

type DealDestination = { readonly source: 'manual' | 'dropdown'; readonly code: string };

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
  protected readonly dealList = toSignal<
    DealListResult | { status: 'loading' },
    { status: 'loading' }
  >(inject(REVIEW_DEALS, { optional: true }) ?? loadDealList(), {
    initialValue: { status: 'loading' },
  });

  applySuggestedDeal(dealId: string): void {
    const list = this.dealList();
    if (
      !this.disabled() &&
      list.status === 'loaded' &&
      list.deals.some((deal) => deal.dealId === dealId)
    ) {
      this.onDealSelected(dealId);
    }
  }

  protected onDealSelected(dealId: string): void {
    this.destination.set({ source: 'dropdown', code: dealId });
    this.changed.emit();
  }

  protected onDealCodeInput(value: string): void {
    this.destination.set({ source: 'manual', code: value });
    this.changed.emit();
  }
}
