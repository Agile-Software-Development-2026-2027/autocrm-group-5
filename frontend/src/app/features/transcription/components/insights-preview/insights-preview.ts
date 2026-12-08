import { Component, input, InputSignal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';

import {
  lucideSparkles,
  lucideDot,
  lucideListTodo,
  lucidePin,
  lucideOctagonX,
} from '@ng-icons/lucide';

import { Insight } from '../../models/insight';
import { Spinner } from '../../../../shared/spinner/spinner';
import { EditableInsight } from '../../../../shared/editable-insight/editable-insight';

@Component({
  imports: [NgIcon, Spinner, EditableInsight],
  providers: [
    provideIcons({
      lucideSparkles,
      lucideDot,
      lucideListTodo,
      lucidePin,
      lucideOctagonX,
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

  get actionPoints() {
    return this.insights().filter((insight: Insight) => insight.type === 'ACTION_POINT');
  }

  get tasks() {
    return this.insights().filter((insight: Insight) => insight.type === 'TASK');
  }
}
