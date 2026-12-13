import {
  Component,
  computed,
  effect,
  input,
  InputSignal,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';

import {
  lucideSparkles,
  lucideListTodo,
  lucidePin,
  lucideOctagonX,
  lucidePlus,
} from '@ng-icons/lucide';

import { Insight, InsightType, SuggestedDeal } from '../../models/insight';
import { Button } from '../../../../shared/button/button';
import { Spinner } from '../../../../shared/spinner/spinner';
import { EditableInsight } from '../../../../shared/editable-insight/editable-insight';

@Component({
  imports: [NgIcon, Spinner, EditableInsight, Button],
  providers: [
    provideIcons({
      lucideSparkles,
      lucideListTodo,
      lucidePin,
      lucideOctagonX,
      lucidePlus,
    }),
  ],
  selector: 'app-insights-preview',
  styleUrl: './insights-preview.css',
  templateUrl: './insights-preview.html',
})
export class InsightsPreview {
  readonly isLoading: InputSignal<boolean> = input<boolean>(false);
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly insights: InputSignal<Insight[]> = input<Insight[]>([]);
  readonly insightsChange = output<Insight[]>();
  readonly suggestedDeal = input<SuggestedDeal | null>(null);
  readonly dealApplicationDisabled = input(false);
  readonly applyDeal = output<string>();

  readonly canAddInsights: InputSignal<boolean> = input<boolean>(true);
  protected readonly addingType = signal<InsightType | null>(null);

  private readonly editableInsights = linkedSignal<
    { readonly items: Insight[]; readonly isLoading: boolean; readonly error: string | null },
    Insight[]
  >({
    source: () => ({
      items: this.insights(),
      isLoading: this.isLoading(),
      error: this.error(),
    }),
    computation: ({ items, isLoading, error }, previous) => {
      if (error) {
        return [];
      }

      if (isLoading) {
        return previous?.value ?? items;
      }

      return items;
    },
  });

  constructor() {
    effect(() => {
      if (!this.canAddInsights()) {
        this.addingType.set(null);
      }
    });
  }

  protected readonly isAddDisabled = computed(() => this.isLoading() || !this.canAddInsights());

  protected readonly actionPoints = computed(() =>
    this.editableInsights().filter((i) => i.type === 'ACTION_POINT'),
  );

  protected readonly tasks = computed(() =>
    this.editableInsights().filter((i) => i.type === 'TASK'),
  );

  protected applySuggestedDeal(): void {
    const deal = this.suggestedDeal();
    if (deal && !this.dealApplicationDisabled()) this.applyDeal.emit(deal.dealId);
  }

  protected startAdd(type: InsightType): void {
    if (this.isAddDisabled()) return;
    this.addingType.set(type);
  }

  protected cancelAdd(): void {
    this.addingType.set(null);
  }

  private emitChange(next: Insight[]): void {
    if (!this.error() && !this.isLoading()) {
      this.insightsChange.emit(next);
    }
  }

  protected onCreateInsight(type: InsightType, text: string): void {
    const newItem: Insight = {
      id: crypto.randomUUID(),
      type,
      text,
    };
    const next = [newItem, ...this.editableInsights()];
    this.editableInsights.set(next);
    this.addingType.set(null);
    this.emitChange(next);
  }

  protected onEditInsight(id: string, text: string): void {
    const next = this.editableInsights().map((item) => (item.id === id ? { ...item, text } : item));
    this.editableInsights.set(next);
    this.emitChange(next);
  }

  protected onDeleteInsight(id: string): void {
    const next = this.editableInsights().filter((item) => item.id !== id);
    this.editableInsights.set(next);
    this.emitChange(next);
  }
}
