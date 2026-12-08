import {
  Component,
  computed,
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

import { Insight, InsightType } from '../../models/insight';
import { Button } from '../../../../shared/button/button';
import { Spinner } from '../../../../shared/spinner/spinner';
import { EditableInsight } from '../../../../shared/editable-insight/editable-insight';

const MOCK_INSIGHTS: Insight[] = [
  {
    id: 'mock-ap-1',
    type: 'ACTION_POINT',
    text: 'Confermare lo sconto del 10% sul piano annuale',
  },
  {
    id: 'mock-ap-2',
    type: 'ACTION_POINT',
    text: 'Allineare il team tecnico sui tempi di integrazione con HubSpot',
  },
  {
    id: 'mock-ap-3',
    type: 'ACTION_POINT',
    text: 'Verificare i requisiti di sicurezza richiesti dal cliente prima del rilascio',
  },
  {
    id: 'mock-ap-4',
    type: 'ACTION_POINT',
    text: 'Condividere il listino aggiornato per le licenze aggiuntive',
  },
  {
    id: 'mock-ap-5',
    type: 'ACTION_POINT',
    text: 'Definire i referenti operativi per la fase di onboarding',
  },
  {
    id: 'mock-task-1',
    type: 'TASK',
    text: 'Inviare la proposta aggiornata a Marco Rossi entro venerdì',
  },
  {
    id: 'mock-task-2',
    type: 'TASK',
    text: 'Pianificare la call di follow-up per la firma del contratto',
  },
  {
    id: 'mock-task-3',
    type: 'TASK',
    text: 'Preparare la documentazione tecnica per l’audit di sicurezza',
  },
  {
    id: 'mock-task-4',
    type: 'TASK',
    text: 'Creare il deal di test su HubSpot e associare i contatti',
  },
];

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

      console.log('ok');
      return items.length > 0 ? items : MOCK_INSIGHTS;
    },
  });

  protected readonly actionPoints = computed(() =>
    this.editableInsights().filter((i) => i.type === 'ACTION_POINT'),
  );

  protected readonly tasks = computed(() =>
    this.editableInsights().filter((i) => i.type === 'TASK'),
  );

  protected startAdd(type: InsightType): void {
    this.addingType.set(type);
  }

  protected cancelAdd(): void {
    this.addingType.set(null);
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
    if (this.insights().length > 0) {
      this.insightsChange.emit(next);
    }
  }

  protected onEditInsight(id: string, text: string): void {
    const next = this.editableInsights().map((item) => (item.id === id ? { ...item, text } : item));
    this.editableInsights.set(next);
    if (this.insights().length > 0) {
      this.insightsChange.emit(next);
    }
  }

  protected onDeleteInsight(id: string): void {
    const next = this.editableInsights().filter((item) => item.id !== id);
    this.editableInsights.set(next);
    if (this.insights().length > 0) {
      this.insightsChange.emit(next);
    }
  }
}
